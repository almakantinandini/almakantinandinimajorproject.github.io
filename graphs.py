"""
Graph Plotter for Interactive Tkinter Dashboards and Result Exports.
"""

import os
import matplotlib.pyplot as plt
import pandas as pd
import seaborn as sns


THICK_PALETTE = ["#4FC3F7", "#FFD54F", "#BA68C8", "#81C784", "#FF8A65", "#4DB6AC"]


class GraphPlotter:
    def __init__(self, metrics_df, class_performance_dfs, target_name="Target"):
        self.metrics_df = metrics_df
        self.class_performance_dfs = class_performance_dfs
        self.target_name = target_name
        os.makedirs("results", exist_ok=True)

    def build_overall_figure(self):
        melted_df = pd.melt(
            self.metrics_df,
            id_vars=["Algorithm"],
            value_vars=["Accuracy", "Precision", "Recall", "F1-Score"],
            var_name="Parameters",
            value_name="Value",
        )
        fig, ax = plt.subplots(figsize=(8.6, 4.5), dpi=96)
        sns.barplot(
            x="Parameters",
            y="Value",
            hue="Algorithm",
            data=melted_df,
            palette=THICK_PALETTE[: max(1, self.metrics_df["Algorithm"].nunique())],
            edgecolor="black",
            ax=ax,
        )
        ax.set_title(
            f"Classifier Performance Comparison ({self.target_name})",
            fontsize=12,
            fontweight="bold",
            color="black",
            pad=10,
        )
        ax.set_ylabel("Score (%)", fontsize=10, fontweight="bold", color="black")
        ax.set_xlabel("Metrics", fontsize=10, fontweight="bold", color="black")
        ax.set_ylim(0, 114)
        ax.tick_params(colors="black", labelsize=9)
        ax.legend(title="Algorithms", loc="lower right", fontsize=8)
        for container in ax.containers:
            ax.bar_label(container, fmt="%.1f", padding=2, color="black", fontsize=8)
        fig.tight_layout()
        fig.savefig(f"results/{self.target_name}_classifier_performance.png", dpi=200, bbox_inches="tight")
        return fig

    def build_class_figure(self, class_name: str):
        class_df = self.class_performance_dfs.get(class_name)
        if class_df is None or class_df.empty:
            return None
        melted = pd.melt(
            class_df,
            id_vars=["Algorithm"],
            value_vars=["Precision", "Recall", "F1-Score"],
            var_name="Parameters",
            value_name="Value",
        )
        fig, ax = plt.subplots(figsize=(8.4, 4.3), dpi=96)
        sns.barplot(
            x="Parameters",
            y="Value",
            hue="Algorithm",
            data=melted,
            palette=THICK_PALETTE[: max(1, class_df["Algorithm"].nunique())],
            edgecolor="black",
            ax=ax,
        )
        ax.set_title(
            f"Class '{class_name}' Comparison ({self.target_name})",
            fontsize=11,
            fontweight="bold",
            color="black",
        )
        ax.set_ylabel("Score (%)", fontsize=10, fontweight="bold", color="black")
        ax.set_xlabel("Metrics", fontsize=10, fontweight="bold", color="black")
        ax.set_ylim(0, 114)
        ax.tick_params(colors="black", labelsize=9)
        ax.legend(title="Algorithms", loc="lower right", fontsize=8)
        for container in ax.containers:
            ax.bar_label(container, fmt="%.1f", padding=2, color="black", fontsize=8)
        fig.tight_layout()
        safe_cls = str(class_name).replace(" ", "_")
        fig.savefig(f"results/{self.target_name}_class_{safe_cls}_performance.png", dpi=200, bbox_inches="tight")
        return fig

    def plot_overall_metrics(self):
        fig = self.build_overall_figure()
        plt.close(fig)

    def plot_class_specific_metrics(self):
        for class_name in self.class_performance_dfs:
            fig = self.build_class_figure(class_name)
            if fig is not None:
                plt.close(fig)

    def plot_all(self):
        self.plot_overall_metrics()
        self.plot_class_specific_metrics()
