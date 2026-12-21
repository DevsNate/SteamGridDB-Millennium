type AdaptiveNavGlyphProps = {
  button: number;
  bAllowKeyboard?: boolean;
  bKnockout?: boolean;
  className?: string;
};

// Millennium: Steam now bundles hundreds of components together. Trial renders
// can read the Library before login and cache errors in Steam's collection store.
export default function AdaptiveNavGlyph(props: AdaptiveNavGlyphProps) {
  const Glyph = (window as Window & {
    __sgdbNavGlyph?: React.ComponentType<AdaptiveNavGlyphProps>;
  }).__sgdbNavGlyph;
  return Glyph ? <Glyph {...props} /> : null;
}
