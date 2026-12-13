// FORECAST.ETS, FORECAST.ETS.CONFINT, FORECAST.ETS.SEASONALITY, FORECAST.ETS.STAT (see forecastEts.ts for how close to Excel they are).
import type { Res } from './formula';
import type { H } from './formulaExtra';
import { normInv } from './formulaExtra';
import { detectSeasonality, etsConfint, etsForecast, etsStats, fitEts, periodOf, prepareSeries } from './forecastEts';
import type { EtsModel, Prepared } from './forecastEts';

type Reg = Record<string, [number, number, (a: Res[], env: never) => Res]>;

export function installExtra7(F: Reg, h: H): void {
  const { E, isArr, scalar, flat, matrix, toNum, serialToParts } = h;
  const monthIndex = (t: number) => { const p = serialToParts(Math.floor(t)); return p.y * 12 + (p.m - 1); };
  const nums = (x: Res): number[] => flat(x).map((v) => { if (typeof v !== 'number') throw E.value(); return v; });
  const opt = (a: Res[], i: number, d: number): number => (a[i] === undefined || a[i] === null || scalar(a[i]) === null ? d : toNum(scalar(a[i])));

  const series = (vals: Res, line: Res, completion: number, aggregation: number): Prepared => {
    const y = nums(vals), t = nums(line);
    if (y.length !== t.length) throw E.na();
    if (completion !== 0 && completion !== 1) throw E.num();
    if (!Number.isInteger(aggregation) || aggregation < 1 || aggregation > 7) throw E.num();
    const p = prepareSeries(y, t, completion as 0 | 1, aggregation, monthIndex);
    if (!p) throw E.num();
    return p;
  };
  const cache = new Map<string, EtsModel>();
  const model = (p: Prepared, seasonality: number): EtsModel => {
    if (!Number.isInteger(seasonality) || seasonality < 0) throw E.num();
    const m = seasonality === 1 ? detectSeasonality(p.y) : seasonality === 0 ? 1 : seasonality;
    const key = `${m}|${p.y.join(',')}`;
    let mod = cache.get(key);
    if (!mod) {
      mod = fitEts(p.y, m);
      cache.set(key, mod);
      if (cache.size > 24) cache.delete(cache.keys().next().value as string);
    }
    return mod;
  };
  /** steps from the last value; ≤ 0 means inside the history */
  const stepsAhead = (p: Prepared, target: number): number => {
    const k = periodOf(p, target, monthIndex);
    if (!isFinite(k) || k < -1e-9) throw E.num();
    return Math.round(k) - (p.y.length - 1);
  };
  const forecastAt = (mod: EtsModel, p: Prepared, target: number): number => {
    const hh = stepsAhead(p, target);
    return hh <= 0 ? mod.fitted[p.y.length - 1 + hh] : etsForecast(mod, hh);
  };
  const mapTarget = (x: Res, f: (t: number) => number): Res => {
    if (!isArr(x)) { const v = scalar(x); if (typeof v !== 'number') throw E.value(); return f(v); }
    return matrix(x).map((row) => row.map((v) => { if (typeof v !== 'number') throw E.value(); return f(v); }));
  };

  F['FORECAST.ETS'] = [3, 6, (a) => {
    const p = series(a[1], a[2], opt(a, 4, 1), opt(a, 5, 1));
    const mod = model(p, opt(a, 3, 1));
    return mapTarget(a[0], (t) => forecastAt(mod, p, t));
  }];
  F['FORECAST.ETS.CONFINT'] = [3, 7, (a) => {
    const conf = opt(a, 3, 0.95);
    if (!(conf > 0 && conf < 1)) throw E.num();
    const p = series(a[1], a[2], opt(a, 5, 1), opt(a, 6, 1));
    const mod = model(p, opt(a, 4, 1));
    const z = normInv((1 + conf) / 2);
    return mapTarget(a[0], (t) => { const hh = stepsAhead(p, t); return etsConfint(mod, Math.max(1, hh), z); });
  }];
  F['FORECAST.ETS.SEASONALITY'] = [2, 4, (a) => {
    const p = series(a[0], a[1], opt(a, 2, 1), opt(a, 3, 1));
    return detectSeasonality(p.y);
  }];
  F['FORECAST.ETS.STAT'] = [3, 6, (a) => {
    const type = Math.trunc(toNum(scalar(a[2])));
    if (type < 1 || type > 8) throw E.num();
    const p = series(a[0], a[1], opt(a, 4, 1), opt(a, 5, 1));
    if (type === 8) return p.step;
    const s = etsStats(model(p, opt(a, 3, 1)));
    return [s.alpha, s.beta, s.gamma, s.mase, s.smape, s.mae, s.rmse][type - 1];
  }];
}
