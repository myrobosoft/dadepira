"""Independent numpy reference for MOORA, COPRAS, EDAS, MABAC, CODAS, ARAS (inputs from tests/fixtures/mcdm-ref.json).
Run:  python3 scripts/mcdm-reference2.py   -> writes tests/fixtures/mcdm-ref2.json"""
import json
import numpy as np

ref = json.load(open('tests/fixtures/mcdm-ref.json'))


def moora(X, w, ben):
    V = X / np.sqrt((X ** 2).sum(0)) * w
    return V[:, ben].sum(1) - V[:, ~ben].sum(1)


def copras(X, w, ben):
    V = X / X.sum(0) * w
    Sp, Sm = V[:, ben].sum(1), V[:, ~ben].sum(1)
    if np.all(Sm == 0):
        return Sp
    return Sp + Sm.min() * Sm.sum() / (Sm * (Sm.min() / Sm).sum())


def edas(X, w, ben):
    AV = X.mean(0)
    pda = np.where(ben, np.maximum(0, X - AV), np.maximum(0, AV - X)) / AV
    nda = np.where(ben, np.maximum(0, AV - X), np.maximum(0, X - AV)) / AV
    SP, SN = (pda * w).sum(1), (nda * w).sum(1)
    return (SP / SP.max() + 1 - SN / SN.max()) / 2


def mabac(X, w, ben):
    lo, hi = X.min(0), X.max(0)
    N = np.where(ben, (X - lo) / (hi - lo), (hi - X) / (hi - lo))
    V = w * (N + 1)
    G = np.prod(V, axis=0) ** (1 / len(X))
    return (V - G).sum(1)


def codas(X, w, ben, tau=0.02):
    lo, hi = X.min(0), X.max(0)
    R = np.where(ben, X / hi, lo / X) * w
    NI = R.min(0)
    E, T = np.sqrt(((R - NI) ** 2).sum(1)), np.abs(R - NI).sum(1)
    m = len(X)
    H = np.zeros(m)
    for i in range(m):
        for k in range(m):
            de = E[i] - E[k]
            H[i] += de + (1.0 if abs(de) >= tau else 0.0) * (T[i] - T[k])
    return H


def aras(X, w, ben):
    A = np.vstack([np.where(ben, X.max(0), X.min(0)), X]).astype(float)
    A[:, ~ben] = 1.0 / A[:, ~ben]
    S = (A / A.sum(0) * w).sum(1)
    return S[1:] / S[0]


out = []
for c in ref['cases']:
    X, ben = np.array(c['X'], float), np.array(c['ben'], bool)
    w = np.array(c['w'], float)
    w = w / w.sum()
    out.append(dict(X=c['X'], ben=c['ben'], w=c['w'], moora=moora(X, w, ben).tolist(), copras=copras(X, w, ben).tolist(), edas=edas(X, w, ben).tolist(),
                    mabac=mabac(X, w, ben).tolist(), codas=codas(X, w, ben).tolist(), aras=aras(X, w, ben).tolist()))
json.dump(out, open('tests/fixtures/mcdm-ref2.json', 'w'))
