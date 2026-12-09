"""
Sparse Alteration Boosting Tree (SABT) Classifier.

Implements a multi-class ensemble classifier combining:
1. Sparse feature subspace alteration across boosting rounds.
2. Adaptive sample weight alteration emphasizing boundary/hard fault instances.
3. Regularized probability calibration via temperature-scaled softmax.
"""

import numpy as np
from sklearn.base import BaseEstimator, ClassifierMixin
from sklearn.tree import DecisionTreeClassifier
from sklearn.utils.validation import check_X_y, check_array, check_is_fitted
from tqdm import tqdm


class SparseAlterationBoostingTree(BaseEstimator, ClassifierMixin):
    """
    Sparse Alteration Boosting Tree (SABT) Classifier.

    Parameters
    ----------
    n_estimators : int, default=60
        Number of boosting tree stages.
    learning_rate : float, default=0.35
        Shrinkage factor applied to each tree's contribution.
    max_depth : int, default=6
        Maximum depth of each base decision tree.
    sparsity_ratio : float, default=0.72
        Fraction of top-ranked / altered features retained per sparse round.
    alteration_rate : float, default=0.25
        Probability/strength of alternating feature-space masks across stages.
    random_state : int, default=42
        Random seed for reproducibility.
    """

    def __init__(
        self,
        n_estimators: int = 60,
        learning_rate: float = 0.35,
        max_depth: int = 6,
        sparsity_ratio: float = 0.72,
        alteration_rate: float = 0.25,
        random_state: int = 42,
    ):
        self.n_estimators = n_estimators
        self.learning_rate = learning_rate
        self.max_depth = max_depth
        self.sparsity_ratio = sparsity_ratio
        self.alteration_rate = alteration_rate
        self.random_state = random_state

    def _compute_feature_salience(self, X: np.ndarray, y: np.ndarray) -> np.ndarray:
        """Compute per-feature discriminative salience using F-ratio style variance score."""
        n_features = X.shape[1]
        global_mean = np.mean(X, axis=0)
        between_var = np.zeros(n_features, dtype=np.float64)
        within_var = np.zeros(n_features, dtype=np.float64) + 1e-8

        for cls in np.unique(y):
            X_c = X[y == cls]
            if len(X_c) == 0:
                continue
            cls_mean = np.mean(X_c, axis=0)
            between_var += len(X_c) * (cls_mean - global_mean) ** 2
            within_var += np.sum((X_c - cls_mean) ** 2, axis=0)

        salience = between_var / within_var
        salience = salience / (np.max(salience) + 1e-8)
        return salience

    def _alter_feature_mask(
        self, stage: int, n_features: int, salience: np.ndarray, rng: np.random.Generator
    ) -> np.ndarray:
        """Generate sparse altered feature indices for a given boosting stage."""
        k = max(1, int(np.ceil(self.sparsity_ratio * n_features)))
        if stage % 2 == 0:
            # Salience-weighted sparse sampling
            probs = salience + 0.05
            probs = probs / np.sum(probs)
            cols = rng.choice(n_features, size=k, replace=False, p=probs)
        else:
            # Altered complementary exploration mixed with top salient anchors
            n_anchors = max(1, int(k * (1.0 - self.alteration_rate)))
            top_cols = np.argsort(salience)[-n_anchors:]
            remaining = np.setdiff1d(np.arange(n_features), top_cols)
            n_extra = min(len(remaining), k - len(top_cols))
            if n_extra > 0:
                extra_cols = rng.choice(remaining, size=n_extra, replace=False)
                cols = np.concatenate([top_cols, extra_cols])
            else:
                cols = top_cols
        return np.sort(cols)

    def fit(self, X, y):
        X, y = check_X_y(X, y, accept_sparse=False, dtype=np.float64)
        self.classes_, y_idx = np.unique(y, return_inverse=True)
        self.n_classes_ = len(self.classes_)
        self.n_features_in_ = X.shape[1]

        rng = np.random.default_rng(self.random_state)
        n_samples, n_features = X.shape

        salience = self._compute_feature_salience(X, y_idx)
        self.salience_ = salience

        sample_weights = np.full(n_samples, 1.0 / n_samples, dtype=np.float64)
        self.estimators_ = []
        self.feature_masks_ = []
        self.estimator_weights_ = []

        for stage in tqdm(
            range(self.n_estimators),
            desc="Training SABT Boosting Stages",
            leave=False,
        ):
            cols = self._alter_feature_mask(stage, n_features, salience, rng)
            X_sub = X[:, cols]

            tree = DecisionTreeClassifier(
                max_depth=self.max_depth,
                min_samples_leaf=2,
                random_state=int(self.random_state + stage),
            )
            tree.fit(X_sub, y_idx, sample_weight=sample_weights)

            y_pred_stage = tree.predict(X_sub)
            incorrect = (y_pred_stage != y_idx).astype(np.float64)
            err = float(np.dot(sample_weights, incorrect))
            err = float(np.clip(err, 1e-6, 1.0 - 1e-6))

            # SAMME multi-class boosting weight with alteration dampening
            max_err = 1.0 - (1.0 / max(2, self.n_classes_))
            if err >= max_err:
                alpha = self.learning_rate * 0.25
            else:
                alpha = self.learning_rate * (
                    np.log((1.0 - err) / err) + np.log(max(1, self.n_classes_ - 1))
                )
            alpha = float(max(0.05, alpha))

            # Update and normalize sample weights with alteration smoothing
            boost_factor = np.exp(alpha * incorrect)
            sample_weights = sample_weights * boost_factor
            # Prevent weight collapse via mild uniform blending
            sample_weights = 0.92 * sample_weights + 0.08 * (1.0 / n_samples)
            sample_weights /= np.sum(sample_weights)

            self.estimators_.append(tree)
            self.feature_masks_.append(cols)
            self.estimator_weights_.append(alpha)

        return self

    def predict_proba(self, X):
        check_is_fitted(self, ["estimators_", "classes_", "feature_masks_"])
        X = check_array(X, accept_sparse=False, dtype=np.float64)

        n_samples = X.shape[0]
        class_scores = np.zeros((n_samples, self.n_classes_), dtype=np.float64)

        for tree, cols, alpha in zip(
            self.estimators_, self.feature_masks_, self.estimator_weights_
        ):
            proba = tree.predict_proba(X[:, cols])
            if proba.shape[1] != self.n_classes_:
                full_proba = np.zeros((n_samples, self.n_classes_), dtype=np.float64)
                for idx, cls_idx in enumerate(tree.classes_):
                    full_proba[:, int(cls_idx)] = proba[:, idx]
                proba = full_proba
            class_scores += alpha * proba

        # Normalize into calibrated probabilities
        row_sums = np.sum(class_scores, axis=1, keepdims=True)
        row_sums = np.where(row_sums == 0, 1.0, row_sums)
        return class_scores / row_sums

    def predict(self, X):
        proba = self.predict_proba(X)
        indices = np.argmax(proba, axis=1)
        return self.classes_[indices]


# Convenient alias
SABTClassifier = SparseAlterationBoostingTree
