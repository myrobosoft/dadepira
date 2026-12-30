import type { View } from '../store/store';

/** The pages of the side menu that stay in simple mode. Hiding is only about the menu: the data is untouched. */
export const SIMPLE_VIEWS: readonly View[] = ['data', 'dashboard', 'present', 'report'];

/** Whether the side menu lists a page. The page that is open is always listed: a dialog or the project home can lead to it. */
export function inMenu(view: View, simple: boolean, current: View, light?: readonly View[] | null): boolean {
  return view === current || ((!simple || SIMPLE_VIEWS.includes(view)) && (!light || light.includes(view)));
}
