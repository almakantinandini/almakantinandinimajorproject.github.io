"""
Extreme Language Network (XLNet) Feature Extraction Module for Multi-Tier
Backend Bug Logs & Telemetry.

Combines a PyTorch Multi-Head Self-Attention XLNet-style Encoder with
subword/token semantic embeddings and standardized telemetry projection.
"""

import math
import os
import re
import joblib
import numpy as np
import torch
import torch.nn as nn
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import StandardScaler
from tqdm import tqdm


class PositionalEncoding(nn.Module):
    """Sinusoidal positional encoding for token sequence ordering."""

    def __init__(self, d_model: int, max_len: int = 128):
        super().__init__()
        pe = torch.zeros(max_len, d_model)
        position = torch.arange(0, max_len, dtype=torch.float32).unsqueeze(1)
        div_term = torch.exp(
            torch.arange(0, d_model, 2, dtype=torch.float32)
            * (-math.log(10000.0) / d_model)
        )
        pe[:, 0::2] = torch.sin(position * div_term)
        if d_model > 1:
            pe[:, 1::2] = torch.cos(position * div_term[: d_model // 2])
        self.register_buffer("pe", pe.unsqueeze(0))

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return x + self.pe[:, : x.size(1), :]


class XLNetEncoder(nn.Module):
    """Multi-head self-attention Extreme Language Network (XLNet) encoder for fault logs."""

    def __init__(self, d_model: int = 64, nhead: int = 4, num_layers: int = 2):
        super().__init__()
        self.pos_enc = PositionalEncoding(d_model=d_model, max_len=96)
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=d_model,
            nhead=nhead,
            dim_feedforward=d_model * 2,
            dropout=0.0,
            activation="gelu",
            batch_first=True,
        )
        self.encoder = nn.TransformerEncoder(
            encoder_layer, num_layers=num_layers, enable_nested_tensor=False
        )
        self.norm = nn.LayerNorm(d_model)

    def forward(self, x: torch.Tensor, pad_mask: torch.Tensor | None = None) -> torch.Tensor:
        h = self.pos_enc(x)
        h = self.encoder(h, src_key_padding_mask=pad_mask)
        h = self.norm(h)
        if pad_mask is not None:
            valid = (~pad_mask).unsqueeze(-1).float()
            pooled = (h * valid).sum(dim=1) / valid.sum(dim=1).clamp(min=1.0)
        else:
            pooled = h.mean(dim=1)
        return pooled


class XLNetFeatureExtractor:
    """
    Extreme Language Network (XLNet) Feature Extractor for multi-tier DevOps
    fault texts and numeric backend telemetry.
    """

    def __init__(self, d_model: int = 64, max_len: int = 48, batch_size: int = 64):
        self.d_model = d_model
        self.max_len = max_len
        self.batch_size = batch_size
        self.tfidf = TfidfVectorizer(
            max_features=2500,
            ngram_range=(1, 2),
            sublinear_tf=True,
        )
        self.svd = TruncatedSVD(n_components=d_model, random_state=42)
        self.telemetry_scaler = StandardScaler()
        self.token_vecs_: dict[str, np.ndarray] = {}
        self.has_numeric_ = False

        torch.manual_seed(42)
        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        self.xlnet_encoder = XLNetEncoder(
            d_model=d_model, nhead=4, num_layers=2
        ).to(self.device)
        self.xlnet_encoder.eval()

    @staticmethod
    def _tokenize(text: str) -> list[str]:
        return re.findall(r"[a-zA-Z0-9_]+", str(text).lower())

    def fit(self, texts: list[str], numeric_matrix: np.ndarray | None = None):
        """Fit TF-IDF + SVD semantic token space and telemetry scaler on corpus."""
        tfidf_mat = self.tfidf.fit_transform(texts)
        n_comp = min(self.d_model, max(2, tfidf_mat.shape[1] - 1))
        if n_comp != self.svd.n_components:
            self.svd = TruncatedSVD(n_components=n_comp, random_state=42)
        self.svd.fit(tfidf_mat)

        vocab = self.tfidf.vocabulary_
        comps = self.svd.components_
        self.token_vecs_ = {}
        for tok, idx in tqdm(vocab.items(), desc="Building XLNet Token Embeddings", leave=False):
            vec = comps[:, idx]
            if len(vec) < self.d_model:
                vec = np.pad(vec, (0, self.d_model - len(vec)))
            self.token_vecs_[tok] = vec.astype(np.float32)

        if numeric_matrix is not None and numeric_matrix.size > 0:
            self.has_numeric_ = True
            self.telemetry_scaler.fit(numeric_matrix.astype(np.float64))
        else:
            self.has_numeric_ = False
        return self

    def _encode_sequence_batch(self, batch_texts: list[str]) -> np.ndarray:
        bsz = len(batch_texts)
        seq_tensor = torch.zeros((bsz, self.max_len, self.d_model), dtype=torch.float32)
        pad_mask = torch.ones((bsz, self.max_len), dtype=torch.bool)

        for i, doc in enumerate(batch_texts):
            toks = self._tokenize(doc)[: self.max_len]
            if not toks:
                pad_mask[i, 0] = False
                continue
            for j, tok in enumerate(toks):
                vec = self.token_vecs_.get(tok)
                if vec is not None:
                    seq_tensor[i, j] = torch.from_numpy(vec)
                pad_mask[i, j] = False

        seq_tensor = seq_tensor.to(self.device)
        pad_mask = pad_mask.to(self.device)
        with torch.no_grad():
            ctx_emb = self.xlnet_encoder(seq_tensor, pad_mask=pad_mask)
            valid = (~pad_mask).unsqueeze(-1).float()
            raw_pool = (seq_tensor * valid).sum(dim=1) / valid.sum(dim=1).clamp(min=1.0)
            combined = 0.65 * raw_pool + 0.35 * ctx_emb
        return combined.cpu().numpy()

    def transform(
        self,
        texts: list[str],
        numeric_matrix: np.ndarray | None = None,
        progress_callback=None,
    ) -> np.ndarray:
        """Extract Extreme Language Network (XLNet) contextual embeddings + scaled telemetry."""
        tfidf_mat = self.tfidf.transform(texts)
        doc_svd = self.svd.transform(tfidf_mat).astype(np.float32)
        if doc_svd.shape[1] < self.d_model:
            doc_svd = np.pad(doc_svd, ((0, 0), (0, self.d_model - doc_svd.shape[1])))

        attn_batches = []
        total = len(texts)
        num_batches = max(1, math.ceil(total / self.batch_size))
        for b_idx, start in enumerate(
            tqdm(
                range(0, total, self.batch_size),
                desc="Extracting XLNet Embeddings",
                leave=False,
            )
        ):
            batch = texts[start : start + self.batch_size]
            attn_batches.append(self._encode_sequence_batch(batch))
            if progress_callback is not None:
                progress_callback((b_idx + 1) / num_batches)

        attn_emb = np.vstack(attn_batches) if attn_batches else np.zeros((0, self.d_model), dtype=np.float32)

        parts = [doc_svd, attn_emb]
        if self.has_numeric_ and numeric_matrix is not None and numeric_matrix.size > 0:
            scaled_num = self.telemetry_scaler.transform(numeric_matrix.astype(np.float64)).astype(np.float32)
            parts.append(scaled_num)

        return np.hstack(parts)

    def fit_transform(
        self,
        texts: list[str],
        numeric_matrix: np.ndarray | None = None,
        progress_callback=None,
    ) -> np.ndarray:
        self.fit(texts, numeric_matrix=numeric_matrix)
        return self.transform(texts, numeric_matrix=numeric_matrix, progress_callback=progress_callback)

    def save(self, path: str) -> None:
        os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        self.xlnet_encoder.cpu()
        joblib.dump(self, path, compress=3)
        self.xlnet_encoder.to(self.device)

    @staticmethod
    def load(path: str) -> "XLNetFeatureExtractor":
        ext = joblib.load(path)
        ext.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        if hasattr(ext, "xlnet_encoder"):
            ext.xlnet_encoder.to(ext.device)
            ext.xlnet_encoder.eval()
        return ext


# Backward-compatible aliases
DevOpsTransformerEncoder = XLNetEncoder
TransformerFeatureExtractor = XLNetFeatureExtractor
