// Compile-time switch for the dark theme. With it off, pages skip the head theme script and
// the toggle, so they stay light whatever the OS prefers. The dark styles and scripts stay in
// place: flip this back to `true` to bring the theme and its toggle back.
// eslint-disable-next-line @typescript-eslint/no-inferrable-types -- a switch: typed as the literal, the checks of it would count as dead code
export const DARK_THEME_ENABLED: boolean = false;
