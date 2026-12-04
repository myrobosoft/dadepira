#!/usr/bin/env python3
"""Reference values for the statistics engine, computed with SciPy.
Usage: python3 scripts/validation/gen_refs.py   (needs numpy + scipy)
Writes tests/fixtures/statRefs.json, which tests/statsValidation.test.ts compares the engine against."""
import json, os, numpy as np
from scipy import stats

rng = np.random.default_rng(20261117)
def r(x): return [float(round(v, 4)) for v in x]

scen = {
  'small':   dict(a=r(rng.normal(5, .3, 8)),  b=r(rng.normal(6.7, .4, 8)), c=r(rng.normal(8.1, .4, 8))),
  'unequal': dict(a=r(rng.normal(10, 2, 25)), b=r(rng.normal(11, 3, 40)),  c=r(rng.normal(12, 2.5, 31))),
  'skewed':  dict(a=r(rng.lognormal(1, .6, 22)), b=r(rng.lognormal(1.3, .6, 28)), c=r(rng.lognormal(1.1, .7, 19))),
  'ties':    dict(a=[float(v) for v in rng.integers(1, 8, 20)], b=[float(v) for v in rng.integers(2, 10, 24)], c=[float(v) for v in rng.integers(3, 12, 18)]),
}
out = {'scipy': __import__('scipy').__version__, 'cases': {}}
for name, d in scen.items():
    a, b, c = (np.array(d[k]) for k in 'abc')
    n = min(len(a), len(b))
    ref = {}
    t = stats.ttest_ind(a, b); ci = t.confidence_interval(); ref['student'] = dict(t=t.statistic, df=t.df, p=t.pvalue, ci=[ci.low, ci.high])
    t = stats.ttest_ind(a, b, equal_var=False); ci = t.confidence_interval(); ref['welch'] = dict(t=t.statistic, df=t.df, p=t.pvalue, ci=[ci.low, ci.high])
    t = stats.ttest_rel(a[:n], b[:n]); ci = t.confidence_interval(); ref['paired'] = dict(t=t.statistic, df=t.df, p=t.pvalue, ci=[ci.low, ci.high])
    t = stats.ttest_1samp(a, 5); ref['oneSample'] = dict(t=t.statistic, df=t.df, p=t.pvalue)
    ref['anova'] = dict(F=stats.f_oneway(a, b, c).statistic, p=stats.f_oneway(a, b, c).pvalue)
    k = stats.kruskal(a, b, c); ref['kruskal'] = dict(H=k.statistic, p=k.pvalue)
    ref['mannWhitney'] = dict(U1=stats.mannwhitneyu(a, b, method='auto').statistic, p=stats.mannwhitneyu(a, b, method='auto').pvalue,
                              p_asym=stats.mannwhitneyu(a, b, method='asymptotic').pvalue,
                              p_exact=(float(stats.mannwhitneyu(a, b, method='exact').pvalue) if len(set(a.tolist() + b.tolist())) == len(a) + len(b) else None))
    try:
        w = stats.wilcoxon(a[:n], b[:n]); ref['wilcoxon'] = dict(W=w.statistic, p=w.pvalue)
    except Exception: pass
    pr = stats.pearsonr(a[:n], b[:n]); ci = pr.confidence_interval(); ref['pearson'] = dict(r=pr.statistic, p=pr.pvalue, ci=[ci.low, ci.high])
    sr = stats.spearmanr(a[:n], b[:n]); ref['spearman'] = dict(r=sr.statistic, p=sr.pvalue)
    ref['levene'] = dict(F=stats.levene(a, b, c, center='median').statistic, p=stats.levene(a, b, c, center='median').pvalue)
    lr = stats.linregress(a[:n], b[:n]); ref['linreg'] = dict(slope=lr.slope, intercept=lr.intercept, r=lr.rvalue, pSlope=lr.pvalue, seSlope=lr.stderr)
    ref['ks'] = dict(D=stats.ks_2samp(a, b).statistic, p=stats.ks_2samp(a, b).pvalue)
    x = np.concatenate([a, b]); ref['shapiro'] = dict(W=stats.shapiro(x).statistic, p=stats.shapiro(x).pvalue)
    if len(x) >= 20:
        nt = stats.normaltest(x); ref['dagostino'] = dict(K2=nt.statistic, p=nt.pvalue)
    th = stats.tukey_hsd(a, b, c); ref['tukey'] = dict(p=[float(th.pvalue[0][1]), float(th.pvalue[0][2]), float(th.pvalue[1][2])])
    if len(a) == len(b) == len(c) or True:
        m = min(len(a), len(b), len(c)); f = stats.friedmanchisquare(a[:m], b[:m], c[:m]); ref['friedman'] = dict(chi2=f.statistic, p=f.pvalue, m=m)
    sd = np.sqrt(((len(a)-1)*a.var(ddof=1) + (len(b)-1)*b.var(ddof=1)) / (len(a)+len(b)-2)); ref['cohenD'] = dict(d=(a.mean()-b.mean())/sd)
    kt = stats.kendalltau(np.arange(len(a)), a)
    S_ = sum(np.sign(a[j] - a[i]) for i in range(len(a)) for j in range(i + 1, len(a)))
    ref['kendall'] = dict(tau=kt.statistic, tau_a=float(S_ / (len(a) * (len(a) - 1) / 2)), p=kt.pvalue)  # the engine reports tau-a; SciPy tau-b
    out['cases'][name] = dict(data=d, ref=json.loads(json.dumps(ref, default=float)))

tabs = {'2x2': [[10, 20], [30, 15]], '2x3': [[12, 18, 9], [7, 25, 14]], '3x3': [[20, 15, 10], [12, 22, 18], [9, 14, 30]], 'fisher': [[3, 1], [1, 3]], 'fisher2': [[12, 5], [4, 14]]}
cont = {}
for k, tb in tabs.items():
    t = np.array(tb); e = {}
    c1 = stats.chi2_contingency(t, correction=False); e['chi2'] = dict(chi2=c1.statistic, df=c1.dof, p=c1.pvalue)
    if t.shape == (2, 2): fe = stats.fisher_exact(t); e['fisher'] = dict(p=fe.pvalue, OR=fe.statistic)
    cont[k] = dict(table=tb, ref=json.loads(json.dumps(e, default=float)))
out['contingency'] = cont
out['mcnemar'] = [dict(b=5, c=12, p=float(stats.binomtest(5, 17, .5).pvalue)), dict(b=3, c=3, p=1.0), dict(b=0, c=9, p=float(stats.binomtest(0, 9, .5).pvalue))]
# multiple regression (OLS by normal equations) and logistic regression (Newton / IRLS), computed with numpy + scipy
def ols(X, y):
    D = np.column_stack([np.ones(len(y)), X]); n, p = D.shape
    beta = np.linalg.solve(D.T @ D, D.T @ y); res = y - D @ beta; df = n - p; mse = res @ res / df
    se = np.sqrt(np.diag(np.linalg.inv(D.T @ D)) * mse); t = beta / se
    sst = ((y - y.mean()) ** 2).sum(); r2 = 1 - (res @ res) / sst; F = ((sst - res @ res) / (p - 1)) / mse
    return dict(beta=beta, se=se, p=2 * stats.t.sf(abs(t), df), r2=r2, F=F, pF=stats.f.sf(F, p - 1, df))
def logit(X, y):
    D = np.column_stack([np.ones(len(y)), X]); b = np.zeros(D.shape[1])
    for _ in range(100):
        mu = 1 / (1 + np.exp(-D @ b)); W = mu * (1 - mu); H = D.T @ (D * W[:, None]); step = np.linalg.solve(H, D.T @ (y - mu)); b = b + step
        if np.abs(step).max() < 1e-12: break
    mu = 1 / (1 + np.exp(-D @ b)); se = np.sqrt(np.diag(np.linalg.inv(D.T @ (D * (mu * (1 - mu))[:, None]))))
    ll = float((y * np.log(mu) + (1 - y) * np.log(1 - mu)).sum()); p0 = y.mean(); ll0 = float(len(y) * (p0 * np.log(p0) + (1 - p0) * np.log(1 - p0)))
    return dict(beta=b, se=se, p=2 * stats.norm.sf(abs(b / se)), loglik=ll, lr=2 * (ll - ll0), lrP=stats.chi2.sf(2 * (ll - ll0), D.shape[1] - 1))
reg = {}
for name, n, k in (('mreg-small', 12, 2), ('mreg-big', 60, 3)):
    X = np.round(rng.normal(0, 1, (n, k)) * [2, 1, 3][:k] + 5, 3); y = np.round(1 + X @ np.array([.8, -.4, .3][:k]) + rng.normal(0, 1, n), 3)
    reg[name] = dict(X=X.tolist(), y=y.tolist(), ref=json.loads(json.dumps(ols(X, y), default=lambda o: o.tolist() if hasattr(o, 'tolist') else float(o))))
for name, n, k in (('logit-small', 30, 2), ('logit-big', 120, 3)):
    X = np.round(rng.normal(0, 1, (n, k)), 3); z = X @ np.array([1.0, -.7, .4][:k]) + .2; y = (rng.random(n) < 1 / (1 + np.exp(-z))).astype(float)
    reg[name] = dict(X=X.tolist(), y=y.tolist(), ref=json.loads(json.dumps(logit(X, y), default=lambda o: o.tolist() if hasattr(o, 'tolist') else float(o))))
out['regression'] = reg

# ---- advanced designs, computed independently with numpy (no statsmodels / lifelines needed) ----
adv = {}
# two-way ANOVA, unbalanced, type III (sum-to-zero coding)
def anova2_t3(y, fa, fb):
    la = sorted(set(fa)); lb = sorted(set(fb)); n = len(y)
    def eff(f, lv):
        return np.array([[1.0 if v == l else (-1.0 if v == lv[-1] else 0.0) for l in lv[:-1]] for v in f])
    A, B = eff(fa, la), eff(fb, lb)
    AB = np.column_stack([A[:, i] * B[:, j] for i in range(A.shape[1]) for j in range(B.shape[1])])
    def sse(cols):
        D = np.column_stack([np.ones(n)] + cols); b = np.linalg.lstsq(D, y, rcond=None)[0]; r = y - D @ b; return float(r @ r)
    full = sse([A, B, AB]); dfe = n - (1 + A.shape[1] + B.shape[1] + AB.shape[1]); mse = full / dfe
    out = {}
    for nm, drop, df in (('A', [B, AB], A.shape[1]), ('B', [A, AB], B.shape[1]), ('AB', [A, B], AB.shape[1])):
        ss = sse(drop) - full; F = (ss / df) / mse; out[nm] = dict(ss=ss, df=df, F=F, p=float(stats.f.sf(F, df, dfe)))
    out['dfe'] = dfe; out['mse'] = mse; return out
yy = np.round(rng.normal(8, 2, 36), 2); fa_ = [str(i % 2) for i in range(36)]; fb_ = [str((i * 7 + i // 5) % 3) for i in range(36)]
adv['anova2'] = dict(y=yy.tolist(), fa=fa_, fb=fb_, ref=json.loads(json.dumps(anova2_t3(yy, fa_, fb_), default=float)))
# repeated-measures ANOVA with Greenhouse-Geisser epsilon
M = np.round(rng.normal(6, 1.5, (14, 4)) + np.arange(4) * 0.8 + rng.normal(0, 1, (14, 1)), 2)
n_, k_ = M.shape; gm = M.mean(); ssc = n_ * ((M.mean(0) - gm) ** 2).sum(); sss = k_ * ((M.mean(1) - gm) ** 2).sum(); sst = ((M - gm) ** 2).sum(); sse_ = sst - ssc - sss
df1, df2 = k_ - 1, (n_ - 1) * (k_ - 1); F_ = (ssc / df1) / (sse_ / df2)
Sg = np.cov(M.T); mS = Sg.mean(); rm_ = Sg.mean(1); eps = (k_ ** 2 * (np.diag(Sg).mean() - mS) ** 2) / ((k_ - 1) * ((Sg ** 2).sum() - 2 * k_ * (rm_ ** 2).sum() + k_ ** 2 * mS ** 2))
adv['rmAnova'] = dict(M=M.tolist(), ref=dict(F=F_, df1=df1, df2=df2, p=float(stats.f.sf(F_, df1, df2)), eps=float(eps), pGG=float(stats.f.sf(F_, df1 * eps, df2 * eps))))
# Kaplan-Meier, log-rank, Cox (Breslow ties)
def km(time, event):
    ts = sorted(set(t for t, e in zip(time, event) if e)); s = 1.0; pts = []
    for t in ts:
        nr = sum(1 for u in time if u >= t); d = sum(1 for u, e in zip(time, event) if u == t and e); s *= 1 - d / nr; pts.append(dict(t=t, s=s, n=nr, d=d))
    med = next((q['t'] for q in pts if q['s'] <= 0.5), None); return pts, med
def logrank(groups):
    ts = sorted(set(t for g in groups for t, e in zip(*g) if e)); k = len(groups); O = np.zeros(k); E = np.zeros(k); V = np.zeros((k, k))
    for t in ts:
        nj = np.array([sum(1 for u in g[0] if u >= t) for g in groups], float); dj = np.array([sum(1 for u, e in zip(*g) if u == t and e) for g in groups], float); n = nj.sum(); d = dj.sum()
        O += dj; E += d * nj / n
        if n > 1: V += d * (n - d) / (n - 1) * (np.diag(nj) / n - np.outer(nj, nj) / n ** 2)
    z = (O - E)[:-1]; chi = float(z @ np.linalg.solve(V[:-1, :-1], z)); return chi, float(stats.chi2.sf(chi, k - 1))
def cox_breslow(time, event, X):
    time = np.array(time, float); event = np.array(event, int); X = np.array(X, float); b = np.zeros(X.shape[1])
    def ll_grad_hess(b):
        ll = 0; g = np.zeros_like(b); H = np.zeros((len(b), len(b)))
        for t in sorted(set(time[event == 1])):
            risk = time >= t; w = np.exp(X[risk] @ b); s0 = w.sum(); s1 = (w[:, None] * X[risk]).sum(0); s2 = (X[risk].T * w) @ X[risk]
            d = (time == t) & (event == 1); dd = d.sum(); ll += (X[d] @ b).sum() - dd * np.log(s0); g += X[d].sum(0) - dd * s1 / s0; H -= dd * (s2 / s0 - np.outer(s1, s1) / s0 ** 2)
        return ll, g, H
    for _ in range(50):
        ll, g, H = ll_grad_hess(b); step = np.linalg.solve(-H, g); b = b + step
        if np.abs(step).max() < 1e-10: break
    ll, g, H = ll_grad_hess(b); se = np.sqrt(np.diag(np.linalg.inv(-H))); ll0 = ll_grad_hess(np.zeros_like(b))[0]
    return dict(beta=b, se=se, ll=ll, ll0=ll0, p=2 * stats.norm.sf(abs(b / se)), lr=2 * (ll - ll0))
def cox_efron(time, event, X):
    from scipy.optimize import minimize
    time = np.array(time, float); event = np.array(event, int); X = np.array(X, float)
    def nll(b):
        ll = 0.0
        for t in sorted(set(time[event == 1])):
            risk = time >= t; d = (time == t) & (event == 1); m = int(d.sum()); w = np.exp(X @ b); s0 = w[risk].sum(); sd = w[d].sum()
            ll += (X[d] @ b).sum()
            for j in range(m): ll -= np.log(s0 - j / m * sd)
        return -ll
    r = minimize(nll, np.zeros(X.shape[1]), method='BFGS', options=dict(gtol=1e-10)); b = r.x
    h = 1e-4; k = len(b); H = np.zeros((k, k))
    for i in range(k):
        for j in range(k):
            ei = np.eye(k)[i] * h; ej = np.eye(k)[j] * h
            H[i, j] = (nll(b + ei + ej) - nll(b + ei - ej) - nll(b - ei + ej) + nll(b - ei - ej)) / (4 * h * h)
    se = np.sqrt(np.diag(np.linalg.inv(H))); ll = -nll(b); ll0 = -nll(np.zeros(k))
    return dict(beta=b, se=se, ll=ll, ll0=ll0, p=2 * stats.norm.sf(abs(b / se)), lr=2 * (ll - ll0))
surv = {}
for nm, tied in (('no-ties', False), ('ties', True)):
    nn = 40
    t = rng.exponential(10, nn); t = np.round(t) + 1 if tied else np.round(t, 3) + 0.001 * np.arange(nn)
    e = (rng.random(nn) < .75).astype(int); g = (np.arange(nn) % 2); x1 = np.round(rng.normal(0, 1, nn), 2); x2 = g.astype(float)
    pts, med = km(t.tolist(), e.tolist()); g0 = ([t[i] for i in range(nn) if g[i] == 0], [int(e[i]) for i in range(nn) if g[i] == 0]); g1 = ([t[i] for i in range(nn) if g[i] == 1], [int(e[i]) for i in range(nn) if g[i] == 1])
    chi, p = logrank([g0, g1]); cx = cox_breslow(t, e, np.column_stack([x1, x2])); cxe = cox_efron(t, e, np.column_stack([x1, x2]))
    surv[nm] = dict(time=t.tolist(), event=e.tolist(), group=g.tolist(), x=np.column_stack([x1, x2]).tolist(), km=dict(pts=pts, median=med), logrank=dict(chi2=chi, p=p),
                    cox=json.loads(json.dumps(cx, default=lambda o: o.tolist() if hasattr(o, 'tolist') else float(o))), coxEfron=json.loads(json.dumps(cxe, default=lambda o: o.tolist() if hasattr(o, 'tolist') else float(o))))
adv['survival'] = surv
out['advanced'] = json.loads(json.dumps(adv, default=lambda o: o.tolist() if hasattr(o, 'tolist') else float(o)))
os.makedirs('tests/fixtures', exist_ok=True)
json.dump(out, open('tests/fixtures/statRefs.json', 'w'), indent=1, default=float)
print('wrote tests/fixtures/statRefs.json (scipy', out['scipy'] + ')')
