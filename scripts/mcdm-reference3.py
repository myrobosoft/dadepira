"""Independent numpy reference for the MEREC, SWARA, rank-order (ROC / RS / RR) and DEMATEL weights.
Run:  python3 scripts/mcdm-reference3.py   -> writes tests/fixtures/mcdm-ref3.json"""
import json
import numpy as np

ref = json.load(open('tests/fixtures/mcdm-ref.json'))
rng = np.random.default_rng(7)


def merec(X, ben):
    X = np.array(X, float)
    lo, hi = X.min(0), X.max(0)
    N = np.where(ben, lo / X, X / hi)
    n = X.shape[1]
    S = np.log(1 + np.abs(np.log(N)).sum(1) / n)
    E = np.zeros(n)
    for j in range(n):
        Sj = np.log(1 + (np.abs(np.log(N)).sum(1) - np.abs(np.log(N[:, j]))) / n)
        E[j] = np.abs(Sj - S).sum()
    return E / E.sum()


def swara(order, s):
    n = len(s)
    q = np.zeros(n)
    prev = 1.0
    for pos, j in enumerate(order):
        q[j] = 1.0 if pos == 0 else prev / (s[j] + 1)
        prev = q[j]
    return q / q.sum()


def rank_w(ranks, kind):
    ranks = np.array(ranks, float)
    n = len(ranks)
    pos = {1: None}
    if kind == 'roc':
        base = np.array([sum(1 / k for k in range(i, n + 1)) / n for i in range(1, n + 1)])
    elif kind == 'rs':
        base = np.array([2 * (n + 1 - i) / (n * (n + 1)) for i in range(1, n + 1)])
    else:
        base = 1 / np.arange(1, n + 1)
        base = base / base.sum()
    order = np.argsort(ranks, kind='stable')
    out = np.zeros(n)
    i = 0
    while i < n:  # ties share the average weight of the positions they occupy
        j = i
        while j + 1 < n and ranks[order[j + 1]] == ranks[order[i]]:
            j += 1
        out[order[i:j + 1]] = base[i:j + 1].mean()
        i = j + 1
    return out / out.sum()


def dematel(Z):
    Z = np.array(Z, float)
    np.fill_diagonal(Z, 0)
    s = max(Z.sum(1).max(), Z.sum(0).max())
    N = Z / s
    T = N @ np.linalg.inv(np.eye(len(Z)) - N)
    r, c = T.sum(1), T.sum(0)
    w = np.sqrt((r + c) ** 2 + (r - c) ** 2)
    return dict(w=(w / w.sum()).tolist(), prominence=(r + c).tolist(), relation=(r - c).tolist())


out = dict(merec=[], swara=[], rank=[], dematel=[])
for c in ref['cases']:
    out['merec'].append(dict(X=c['X'], ben=c['ben'], w=merec(c['X'], np.array(c['ben'], bool)).tolist()))
for n in (3, 4, 6, 7):
    order = rng.permutation(n).tolist()
    s = np.round(rng.uniform(0, 0.6, n), 2).tolist()
    out['swara'].append(dict(order=order, s=s, w=swara(order, s).tolist()))
for ranks in ([1, 2, 3], [3, 1, 2, 4], [1, 2, 2, 4, 5], [2, 2, 2], [5, 4, 3, 2, 1, 6]):
    out['rank'].append(dict(ranks=ranks, **{k: rank_w(ranks, k).tolist() for k in ('roc', 'rs', 'rr')}))
for n in (3, 4, 5, 6):
    Z = rng.integers(0, 5, (n, n))
    np.fill_diagonal(Z, 0)
    out['dematel'].append(dict(Z=Z.tolist(), **dematel(Z)))
json.dump(out, open('tests/fixtures/mcdm-ref3.json', 'w'))
