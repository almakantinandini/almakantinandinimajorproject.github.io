"""
Live Metrics Calculator for Multi-Tier Backend Bug Localization and Severity Triaging.
Computes Accuracy, Precision, Recall, F1-Score, Confusion Matrix, and One-vs-Rest ROC.
"""

import os
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from sklearn.metrics import (
    accuracy_score,
    auc,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_curve,
)
from sklearn.preprocessing import label_binarize


class MetricsCalculator:
    def __init__(self, labels, text_widget=None):
        self.labels = list(labels)
        self.text = text_widget

        self.precision = []
        self.recall = []
        self.fscore = []
        self.accuracy = []

        self.metrics_df = pd.DataFrame(
            columns=["Algorithm", "Accuracy", "Precision", "Recall", "F1-Score"]
        )
        self.class_report_df = pd.DataFrame()
        self.class_performance_dfs = {}
        self.latest_eval = {}

        os.makedirs("results", exist_ok=True)

    def calculate_metrics(self, algorithm, predict, y_test, y_score=None, show_plot=False):
        categories = self.labels

        # Live measured overall metrics
        a = accuracy_score(y_test, predict) * 100.0
        p = precision_score(y_test, predict, average="macro", zero_division=0) * 100.0
        r = recall_score(y_test, predict, average="macro", zero_division=0) * 100.0
        f = f1_score(y_test, predict, average="macro", zero_division=0) * 100.0

        self.accuracy.append(a)
        self.precision.append(p)
        self.recall.append(r)
        self.fscore.append(f)

        metrics_entry = pd.DataFrame(
            {
                "Algorithm": [algorithm],
                "Accuracy": [a],
                "Precision": [p],
                "Recall": [r],
                "F1-Score": [f],
            }
        )
        # Replace existing entry for the same algorithm if re-run
        if not self.metrics_df.empty and algorithm in self.metrics_df["Algorithm"].values:
            self.metrics_df = self.metrics_df[self.metrics_df["Algorithm"] != algorithm]
        self.metrics_df = pd.concat([self.metrics_df, metrics_entry], ignore_index=True)

        report_text = classification_report(
            y_test,
            predict,
            labels=list(range(len(categories))),
            target_names=[str(c) for c in categories],
            zero_division=0,
        )
        CR = classification_report(
            y_test,
            predict,
            labels=list(range(len(categories))),
            target_names=[str(c) for c in categories],
            output_dict=True,
            zero_division=0,
        )

        if self.text is not None:
            self.text.insert("end", f"{algorithm} Accuracy  : {a:.4f}%\n")
            self.text.insert("end", f"{algorithm} Precision : {p:.4f}%\n")
            self.text.insert("end", f"{algorithm} Recall    : {r:.4f}%\n")
            self.text.insert("end", f"{algorithm} F1-Score  : {f:.4f}%\n\n")
            self.text.insert("end", f"{algorithm} Classification Report\n")
            self.text.insert("end", report_text + "\n")

        cr_df = pd.DataFrame(CR).transpose()
        cr_df["Algorithm"] = algorithm
        self.class_report_df = pd.concat([self.class_report_df, cr_df], ignore_index=False)

        for category in categories:
            cat_str = str(category)
            class_entry = pd.DataFrame(
                {
                    "Algorithm": [algorithm],
                    "Precision": [CR[cat_str]["precision"] * 100.0],
                    "Recall": [CR[cat_str]["recall"] * 100.0],
                    "F1-Score": [CR[cat_str]["f1-score"] * 100.0],
                    "Support": [CR[cat_str]["support"]],
                }
            )
            if cat_str not in self.class_performance_dfs:
                self.class_performance_dfs[cat_str] = pd.DataFrame(
                    columns=["Algorithm", "Precision", "Recall", "F1-Score", "Support"]
                )
            existing_df = self.class_performance_dfs[cat_str]
            if not existing_df.empty and algorithm in existing_df["Algorithm"].values:
                existing_df = existing_df[existing_df["Algorithm"] != algorithm]
            self.class_performance_dfs[cat_str] = pd.concat(
                [existing_df, class_entry], ignore_index=True
            )

        # Confusion Matrix Figure
        conf_matrix = confusion_matrix(
            y_test, predict, labels=list(range(len(categories)))
        )
        cm_fig, cm_ax = plt.subplots(figsize=(5.6, 4.4), dpi=100)
        sns.heatmap(
            conf_matrix,
            xticklabels=categories,
            yticklabels=categories,
            annot=True,
            cmap="YlGnBu",
            fmt="d",
            cbar=True,
            ax=cm_ax,
            annot_kws={"color": "black", "weight": "bold"},
        )
        cm_ax.set_title(f"{algorithm} Confusion Matrix", fontsize=11, fontweight="bold", color="black", pad=10)
        cm_ax.set_ylabel("True Class", fontsize=10, fontweight="bold", color="black")
        cm_ax.set_xlabel("Predicted Class", fontsize=10, fontweight="bold", color="black")
        cm_ax.tick_params(colors="black", labelsize=8)
        plt.setp(cm_ax.get_xticklabels(), rotation=25, ha="right", color="black")
        plt.setp(cm_ax.get_yticklabels(), rotation=0, color="black")
        cm_fig.tight_layout()
        safe_alg = algorithm.replace(" ", "_").replace("[", "").replace("]", "")
        cm_fig.savefig(f"results/{safe_alg}_confusion_matrix.png", dpi=200, bbox_inches="tight")
        if show_plot:
            plt.show()
        else:
            plt.close(cm_fig)

        # ROC Curve Figure
        roc_fig = None
        roc_auc = {}
        if y_score is not None:
            y_test_arr = np.array(y_test)
            if y_test_arr.dtype.kind in ("U", "S", "O"):
                class_indices = {c: i for i, c in enumerate(categories)}
                y_test_num = np.array([class_indices[y] for y in y_test_arr])
            else:
                y_test_num = y_test_arr.astype(int)

            n_classes = len(categories)
            if n_classes == 2:
                y_test_bin = np.column_stack([1 - y_test_num, y_test_num])
            else:
                y_test_bin = label_binarize(y_test_num, classes=list(range(n_classes)))

            fpr, tpr = {}, {}
            for i in range(n_classes):
                fpr[i], tpr[i], _ = roc_curve(y_test_bin[:, i], y_score[:, i])
                roc_auc[i] = auc(fpr[i], tpr[i])

            fpr["micro"], tpr["micro"], _ = roc_curve(y_test_bin.ravel(), y_score.ravel())
            roc_auc["micro"] = auc(fpr["micro"], tpr["micro"])

            roc_fig, roc_ax = plt.subplots(figsize=(5.6, 4.4), dpi=100)
            palette = ["#0277BD", "#2E7D32", "#EF6C00", "#8E24AA", "#C62828", "#00838F"]
            for i in range(n_classes):
                roc_ax.plot(
                    fpr[i],
                    tpr[i],
                    color=palette[i % len(palette)],
                    label=f"{categories[i]} (AUC = {roc_auc[i]:.3f})",
                    linewidth=2.2,
                )
            roc_ax.plot(
                fpr["micro"],
                tpr["micro"],
                linestyle="--",
                color="black",
                linewidth=2.5,
                label=f"Micro-avg (AUC = {roc_auc['micro']:.3f})",
            )
            roc_ax.plot([0, 1], [0, 1], "k:", linewidth=1.2, label="Baseline")
            roc_ax.set_title(f"{algorithm} ROC Curves", fontsize=11, fontweight="bold", color="black")
            roc_ax.set_xlabel("False Positive Rate", fontsize=10, fontweight="bold", color="black")
            roc_ax.set_ylabel("True Positive Rate", fontsize=10, fontweight="bold", color="black")
            roc_ax.tick_params(colors="black", labelsize=8)
            roc_ax.legend(loc="lower right", fontsize=8)
            roc_ax.grid(True, alpha=0.3)
            roc_fig.tight_layout()
            roc_fig.savefig(f"results/{safe_alg}_roc_curve.png", dpi=200, bbox_inches="tight")
            if show_plot:
                plt.show()
            else:
                plt.close(roc_fig)

        self.latest_eval[algorithm] = {
            "accuracy": a,
            "precision": p,
            "recall": r,
            "f1_score": f,
            "conf_matrix": conf_matrix,
            "report_text": report_text,
            "roc_auc": roc_auc,
            "y_test": np.array(y_test),
            "y_score": y_score,
        }
        return self.latest_eval[algorithm]

    def build_confusion_figure(self, algorithm: str):
        info = self.latest_eval.get(algorithm)
        if info is None:
            return None
        fig, ax = plt.subplots(figsize=(5.4, 4.2), dpi=96)
        sns.heatmap(
            info["conf_matrix"],
            xticklabels=self.labels,
            yticklabels=self.labels,
            annot=True,
            cmap="YlGnBu",
            fmt="d",
            cbar=True,
            ax=ax,
            annot_kws={"color": "black", "weight": "bold"},
        )
        ax.set_title(f"{algorithm} Confusion Matrix", fontsize=10, fontweight="bold", color="black")
        ax.set_ylabel("True Class", fontsize=9, fontweight="bold", color="black")
        ax.set_xlabel("Predicted Class", fontsize=9, fontweight="bold", color="black")
        ax.tick_params(colors="black", labelsize=8)
        plt.setp(ax.get_xticklabels(), rotation=22, ha="right", color="black")
        plt.setp(ax.get_yticklabels(), rotation=0, color="black")
        fig.tight_layout()
        return fig

    def build_roc_figure(self, algorithm: str):
        info = self.latest_eval.get(algorithm)
        if info is None or info["y_score"] is None:
            return None
        y_test = info["y_test"]
        y_score = info["y_score"]
        n_classes = len(self.labels)
        y_test_num = y_test.astype(int)
        if n_classes == 2:
            y_test_bin = np.column_stack([1 - y_test_num, y_test_num])
        else:
            y_test_bin = label_binarize(y_test_num, classes=list(range(n_classes)))

        fig, ax = plt.subplots(figsize=(5.4, 4.2), dpi=96)
        palette = ["#0277BD", "#2E7D32", "#EF6C00", "#8E24AA", "#C62828", "#00838F"]
        for i in range(n_classes):
            fpr_i, tpr_i, _ = roc_curve(y_test_bin[:, i], y_score[:, i])
            auc_i = auc(fpr_i, tpr_i)
            ax.plot(
                fpr_i,
                tpr_i,
                color=palette[i % len(palette)],
                linewidth=2.0,
                label=f"{self.labels[i]} ({auc_i:.3f})",
            )
        fpr_m, tpr_m, _ = roc_curve(y_test_bin.ravel(), y_score.ravel())
        auc_m = auc(fpr_m, tpr_m)
        ax.plot(fpr_m, tpr_m, "k--", linewidth=2.3, label=f"Micro-avg ({auc_m:.3f})")
        ax.plot([0, 1], [0, 1], "k:", linewidth=1.1)
        ax.set_title(f"{algorithm} ROC Curves", fontsize=10, fontweight="bold", color="black")
        ax.set_xlabel("False Positive Rate", fontsize=9, fontweight="bold", color="black")
        ax.set_ylabel("True Positive Rate", fontsize=9, fontweight="bold", color="black")
        ax.tick_params(colors="black", labelsize=8)
        ax.legend(loc="lower right", fontsize=7.5)
        ax.grid(True, alpha=0.3)
        fig.tight_layout()
        return fig

    def plot_classification_graphs(self, show_plot=False):
        os.makedirs("results", exist_ok=True)
        if self.metrics_df.empty:
            return pd.DataFrame()

        melted_df = pd.melt(
            self.metrics_df,
            id_vars=["Algorithm"],
            value_vars=["Accuracy", "Precision", "Recall", "F1-Score"],
            var_name="Parameters",
            value_name="Value",
        )

        fig, ax = plt.subplots(figsize=(10, 5), dpi=100)
        sns.barplot(
            x="Parameters",
            y="Value",
            hue="Algorithm",
            data=melted_df,
            palette=["#4FC3F7", "#FFD54F", "#BA68C8", "#81C784"],
            edgecolor="black",
            ax=ax,
        )
        ax.set_title("Classifier Performance Comparison", fontsize=13, fontweight="bold", color="black")
        ax.set_ylabel("Score (%)", fontsize=11, fontweight="bold", color="black")
        ax.set_xlabel("Metrics", fontsize=11, fontweight="bold", color="black")
        ax.set_ylim(0, 112)
        ax.tick_params(colors="black")
        ax.legend(title="Algorithms", bbox_to_anchor=(1.02, 1), loc="upper left")
        for container in ax.containers:
            ax.bar_label(container, fmt="%.1f", padding=2, color="black", fontsize=8)
        fig.tight_layout()
        fig.savefig("results/classifier_performance.png", dpi=200, bbox_inches="tight")
        if show_plot:
            plt.show()
        else:
            plt.close(fig)

        return self.metrics_df[["Algorithm", "Accuracy", "Precision", "Recall", "F1-Score"]].round(3)
