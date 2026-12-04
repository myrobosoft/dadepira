# Independent reference implementation (numpy/scipy) used to generate tests/fixtures/mcdm-ref.json.
#   python3 scripts/mcdm-reference.py
# The TypeScript implementation in src/core/mcdm must reproduce these numbers (tests/mcdm.test.ts).
import json, numpy as np
from scipy.optimize import linprog

rs = np.random.RandomState(20261123)
out = {"cases": [], "ahp": [], "bwm": []}

def rank_desc(s): return [1 + int(np.sum(s > v + 1e-12)) for v in s]
def rank_asc(s): return [1 + int(np.sum(s < v - 1e-12)) for v in s]

def norm_max(X, ben):
    R = np.zeros_like(X)
    for j in range(X.shape[1]):
        R[:, j] = X[:, j] / X[:, j].max() if ben[j] else X[:, j].min() / X[:, j]
    return R

def topsis(X, w, ben):
    R = X / np.sqrt((X ** 2).sum(0)); V = R * w
    ip = np.where(ben, V.max(0), V.min(0)); im = np.where(ben, V.min(0), V.max(0))
    dp = np.sqrt(((V - ip) ** 2).sum(1)); dm = np.sqrt(((V - im) ** 2).sum(1))
    return dm / (dp + dm)

def vikor(X, w, ben, v=0.5):
    f_best = np.where(ben, X.max(0), X.min(0)); f_worst = np.where(ben, X.min(0), X.max(0))
    T = w * np.abs(f_best - X) / np.abs(f_best - f_worst)
    S = T.sum(1); R = T.max(1)
    Q = v * (S - S.min()) / (S.max() - S.min()) + (1 - v) * (R - R.min()) / (R.max() - R.min())
    return S, R, Q

def promethee(X, w, ben):
    m, n = X.shape; pi = np.zeros((m, m))
    for j in range(n):
        p = X[:, j].max() - X[:, j].min()
        d = X[:, [j]] - X[:, j][None, :]
        if not ben[j]: d = -d
        P = np.clip(d / p, 0, 1)
        pi += w[j] * P
    np.fill_diagonal(pi, 0)
    return pi.sum(1) / (m - 1) - pi.sum(0) / (m - 1)

def electre(X, w, ben):
    m, n = X.shape
    R = X / np.sqrt((X ** 2).sum(0)); V = R * w
    V = np.where(ben, V, -V)
    C = np.zeros((m, m)); D = np.zeros((m, m))
    for i in range(m):
        for k in range(m):
            if i == k: continue
            ge = V[i] >= V[k] - 1e-12
            C[i, k] = w[ge].sum()
            diff = V[k] - V[i]
            den = np.abs(V[i] - V[k]).max()
            D[i, k] = 0 if den < 1e-12 else (diff[~ge].max() / den if (~ge).any() else 0)
    mask = ~np.eye(m, dtype=bool)
    cb, db = C[mask].mean(), D[mask].mean()
    E = ((C >= cb - 1e-12) & (D <= db + 1e-12) & mask).astype(int)
    return (E.sum(1) - E.sum(0)).astype(float), E.tolist()

def entropy(X):
    m, n = X.shape; d = []
    for j in range(n):
        v = X[:, j]
        if v.min() <= 0: v = v - v.min() + 1e-9
        p = v / v.sum(); e = -(p * np.log(p)).sum() / np.log(m); d.append(1 - e)
    d = np.array(d); return d / d.sum()

def critic(X, ben):
    m, n = X.shape; N = np.zeros_like(X)
    for j in range(n):
        lo, hi = X[:, j].min(), X[:, j].max()
        N[:, j] = (X[:, j] - lo) / (hi - lo) if ben[j] else (hi - X[:, j]) / (hi - lo)
    sd = N.std(0); r = np.corrcoef(N.T)
    C = sd * (1 - r).sum(0)
    return C / C.sum()

for case in range(6):
    m = int(rs.randint(4, 9)); n = int(rs.randint(3, 7))
    X = np.round(rs.uniform(5, 100, (m, n)), 2)
    ben = [bool(b) for b in rs.rand(n) > 0.4]
    w = rs.dirichlet(np.ones(n)); ben_a = np.array(ben)
    R = norm_max(X, ben)
    saw = (R * w).sum(1); wpm = np.prod(R ** w, axis=1); waspas = 0.5 * saw + 0.5 * wpm
    tp = topsis(X, w, ben_a); S, Rr, Q = vikor(X, w, ben_a); pm = promethee(X, w, ben_a); el, E = electre(X, w, ben_a)
    out["cases"].append({
        "X": X.tolist(), "ben": ben, "w": w.tolist(),
        "saw": saw.tolist(), "waspas": waspas.tolist(), "topsis": tp.tolist(),
        "vikor": {"S": S.tolist(), "R": Rr.tolist(), "Q": Q.tolist()},
        "promethee": pm.tolist(), "electre": {"net": el.tolist(), "E": E},
        "entropy": entropy(X).tolist(), "critic": critic(X, ben_a).tolist(),
    })

# AHP: random reciprocal matrices of Saaty values + Saaty's classic example
RI = {1: 0, 2: 0, 3: 0.58, 4: 0.9, 5: 1.12, 6: 1.24, 7: 1.32, 8: 1.41, 9: 1.45}
def ahp(A):
    vals, vecs = np.linalg.eig(A); k = np.argmax(vals.real)
    w = np.abs(vecs[:, k].real); w = w / w.sum(); lam = vals[k].real; n = len(A)
    ci = (lam - n) / (n - 1); return w, lam, ci, (ci / RI[n] if RI[n] else 0)
mats = [np.array([[1, 3, 5], [1 / 3, 1, 3], [1 / 5, 1 / 3, 1]])]
scale = [1 / 9, 1 / 7, 1 / 5, 1 / 3, 1, 3, 5, 7, 9, 2, 4, 1 / 2, 1 / 4]
for n in (4, 5, 6):
    A = np.ones((n, n))
    for i in range(n):
        for j in range(i + 1, n):
            A[i, j] = scale[rs.randint(len(scale))]; A[j, i] = 1 / A[i, j]
    mats.append(A)
for A in mats:
    w, lam, ci, cr = ahp(A)
    out["ahp"].append({"A": A.tolist(), "w": w.tolist(), "lambda": lam, "ci": ci, "cr": cr})

# BWM (linear model) via scipy linprog
BWM_CI = {1: 0, 2: 0.44, 3: 1.0, 4: 1.63, 5: 2.3, 6: 3.0, 7: 3.73, 8: 4.47, 9: 5.23}
def bwm(n, b, wo, bo, ow):
    A, ub = [], []
    for j in range(n):
        if j != b:
            r = np.zeros(n + 1); r[b] = 1; r[j] = -bo[j]; r[n] = -1; A.append(r); ub.append(0)
            r = np.zeros(n + 1); r[b] = -1; r[j] = bo[j]; r[n] = -1; A.append(r); ub.append(0)
        if j != wo:
            r = np.zeros(n + 1); r[j] = 1; r[wo] = -ow[j]; r[n] = -1; A.append(r); ub.append(0)
            r = np.zeros(n + 1); r[j] = -1; r[wo] = ow[j]; r[n] = -1; A.append(r); ub.append(0)
    Aeq = [np.r_[np.ones(n), 0]]
    res = linprog(np.r_[np.zeros(n), 1], A_ub=np.array(A), b_ub=ub, A_eq=Aeq, b_eq=[1], bounds=[(0, None)] * (n + 1), method="highs")
    return res.x[:n], res.x[n]
# a perfectly consistent case: true weights → comparisons
tw = np.array([0.4, 0.3, 0.2, 0.1])
out["bwm"].append({"n": 4, "best": 0, "worst": 3, "bo": (tw[0] / tw).tolist(), "ow": (tw / tw[3]).tolist(), "w": tw.tolist(), "xi": 0.0})
for (n, b, wo, bo, ow) in [
    (5, 1, 3, [3, 1, 2, 8, 4], [4, 6, 3, 1, 2]),
    (4, 2, 0, [6, 4, 1, 3], [1, 2, 7, 3]),
    (6, 0, 5, [1, 2, 4, 3, 6, 9], [9, 6, 4, 5, 2, 1]),
]:
    w, xi = bwm(n, b, wo, bo, ow)
    out["bwm"].append({"n": n, "best": b, "worst": wo, "bo": bo, "ow": ow, "w": w.tolist(), "xi": float(xi)})

json.dump(out, open("tests/fixtures/mcdm-ref.json", "w"))
print("cases", len(out["cases"]), "ahp", len(out["ahp"]), "bwm", len(out["bwm"]))
