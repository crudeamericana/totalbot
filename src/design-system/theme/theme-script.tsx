const THEME_STORAGE_KEY = "ds-theme";

/**
 * Resolves the stored preference (light | dark | system) to a concrete theme
 * and writes it to <html data-ds-theme> before first paint. Render it once,
 * at the top of any layout built on the design system.
 */
const script = `(function(){try{var k="${THEME_STORAGE_KEY}";var p=localStorage.getItem(k)||"system";var d=p==="dark"||(p==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.dsTheme=d?"dark":"light";}catch(e){document.documentElement.dataset.dsTheme="light";}})();`;

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}
