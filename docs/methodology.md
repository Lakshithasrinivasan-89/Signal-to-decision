# Mathematical & Statistical Methodology

## 1. NLP Text Cleaning, Embeddings & Clustering
1. **Text Normalization**: Strips HTML tags, URLs, boilerplate email signatures, and redundant whitespace.
2. **Semantic Embeddings**:
   - Primary mode: `sentence-transformers` (`all-MiniLM-L6-v2`) L2-normalized dense vectors when `USE_SENTENCE_TRANSFORMERS=true`.
   - Deterministic offline fallback: Sublinear TF-IDF ($1\text{-}2$ n-grams) projected via `TruncatedSVD` (Latent Semantic Analysis, up to 64 dimensions) and L2-normalized.
3. **Clustering & Automatic $k$ Selection**:
   - Supports HDBSCAN (`sklearn.cluster.HDBSCAN`) or Silhouette-optimized K-Means searching $k \in [3, \min(9, \lfloor n/4 \rfloor)]$ to maximize mean cosine Silhouette Score:
     $$s(i) = \frac{b(i) - a(i)}{\max(a(i), b(i))}$$
   - **Cluster Confidence**: Mean cosine similarity $\frac{1}{|C|} \sum_{x \in C} \cos(x, \mu_C) \times 100$.
   - **Cluster Labeling**: Discriminative c-TF-IDF comparing cluster text against remaining documents.
4. **Sentiment Scoring**: Negation- and intensifier-aware lexicon scorer producing $s \in [-1, 1]$ mapped to `NEGATIVE` ($s \le -0.15$), `NEUTRAL`, and `POSITIVE` ($s \ge 0.15$).

## 2. Funnel & Cohort Analytics
- **Ordered Sequential Funnel**: For each user $u$, let $t_1$ be their earliest occurrence of Step 1. Step $k$ is matched at the earliest event $e_k$ with $t_k \ge t_{k-1}$ and $t_k - t_1 \le W$ (conversion window).
  - Overall Conversion Rate at step $k$: $C_k = \frac{N_k}{N_1} \times 100\%$.
  - Cumulative Drop-off Rate: $D_k = 100\% - C_k$.
  - Inter-step latency is reported as the **median** of $t_k - t_{k-1}$.
- **Cohort Analysis**: Users are grouped by their **first-activity ISO week** $c_0$. For each offset week $p \ge 0$, **Subsequent Activity Rate** is $\frac{|\{u \in c_0 : u \text{ active in } c_0 + p\}|}{|c_0|} \times 100\%$.

## 3. Transparent Weighted Feature Prioritization
Weights $(w_I, w_F, w_C, w_E)$ must satisfy $w_I, w_F, w_C, w_E \in [0, 100]$ and $w_I + w_F + w_C + w_E = 100$.

**Frequency Normalization** over distinct affected users $u_i$ (configurable per run):
- `LOG_DISTINCT_USERS` (default): $F_i = 100 \cdot \min\left(1, \frac{\ln(1 + u_i)}{\ln(1 + \max(\max_j u_j, 10))}\right)$
- `LINEAR_MIN_MAX`: $F_i = 100 \cdot \frac{u_i}{\max_j u_j}$
- `PERCENTILE_RANK`: $F_i = 100 \cdot \frac{\text{rank}(u_i) - 1}{n - 1}$

**Priority Score Formula**:
$$\text{Priority Score}_i = \frac{w_I}{100} I_i + \frac{w_F}{100} F_i + \frac{w_C}{100} C_i + \frac{w_E}{100}(100 - E_i)$$

## 4. Sensitivity Analysis
Given baseline ranks $R_i$ and scenario ranks $R'_i$ across $n$ features:
- Rank movement $\Delta R_i = R_i - R'_i$ (positive indicates upward promotion).
- **Spearman Rank Correlation**:
  $$\rho = 1 - \frac{6 \sum_{i=1}^{n} (R_i - R'_i)^2}{n(n^2 - 1)}$$
- Features with $|\Delta R_i| \ge 2$ or $|\Delta \text{Score}_i| \ge 6$ are flagged as **Rank-Sensitive**.

## 5. Experiment Evaluation (Two-Proportion Z-Test & Non-Randomized Bounds)
For randomized A/B tests with control $(n_1, x_1)$ and treatment $(n_2, x_2)$, $\hat{p}_1 = x_1/n_1$, $\hat{p}_2 = x_2/n_2$:
- **Assumption Guard**: Significance is computed **only** when $n_1, n_2 \ge 30$ and $x_1, n_1-x_1, x_2, n_2-x_2 \ge 5$.
- Pooled proportion $\hat{p} = \frac{x_1 + x_2}{n_1 + n_2}$, pooled standard error $SE_0 = \sqrt{\hat{p}(1-\hat{p})\left(\frac{1}{n_1} + \frac{1}{n_2}\right)}$.
- Test statistic $z = \frac{\hat{p}_2 - \hat{p}_1}{SE_0}$, two-tailed $p = 2(1 - \Phi(|z|))$.
- 95% Wald confidence interval: $(\hat{p}_2 - \hat{p}_1) \pm 1.959964 \sqrt{\frac{\hat{p}_1(1-\hat{p}_1)}{n_1} + \frac{\hat{p}_2(1-\hat{p}_2)}{n_2}}$.
- Non-randomized designs (`BEFORE_AFTER`, `METRIC_TREND`, `QUALITATIVE_VALIDATION`) omit $p$-values and explicitly document causal confounding limitations.
