// Separate module so that only the browser build (Vite) ever sees the `?worker&inline` import.
import AdvisorWorker from './advisor.worker?worker&inline';

export const makeAdvisorWorker = (): Worker => new AdvisorWorker();
