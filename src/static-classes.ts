import { findModule, findClassModule } from '@decky/ui';

export const libraryAssetImageClasses = findModule((mod) => typeof mod === 'object' && mod?.PortraitImage && mod?.Container && mod?.LandscapeImage);
export const gamepadLibraryClasses = findModule((mod) => typeof mod === 'object' && mod?.GamepadLibrary);
// Millennium: since Steam's December 2026 build this map is only reachable as a class module,
// which keeps class names only, so LabelHeight (a size) falls back to Steam's value.
const homeCarouselClassMap = findClassModule((m) => m.Featured && m.FeaturedSeparator && m.CarouselGameLabelWrapper) as any;
export const homeCarouselClasses = homeCarouselClassMap && { LabelHeight: '52px', ...homeCarouselClassMap };
export const appportraitClasses = findModule((mod) => typeof mod === 'object' && mod?.AppPortraitBanner);
export const appgridClasses = findModule((mod) => typeof mod === 'object' && mod?.LibraryImageBackgroundGlow);
// seems to have Marquee, info box, and subheader stuff
// Millennium: Steam's December 2026 build dropped BackgroundAnimation from this map.
export const miscInfoClasses = findClassModule((m) => m.ResetOnPause && m.Content && m.Playing && m.Marquee && m.Container) as any;
export const keyboardGlyphClasses = findClassModule((m) => m.KeyCap && m.Inner && m.KeyboardChordGlyph) as any;