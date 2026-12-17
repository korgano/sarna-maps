import path from 'path';
import { BorderSection } from '../../../compute';
import { FactionRegistry, getRandomColor, logger, sanitizeCssColor, TextTemplate } from '../../../common';
import { generateSectionPath } from './generate-section-path';
import { EMPTY_FACTION } from '../../../compute/constants';
import { borderStyleForConfig } from './render-border-loops';

/**
 * Generates the markup and css to render out borders.
 *
 * STYLE: REGIONAL BORDER
 *   - stroke: #000 (or faction color via regional-border-section-faction.css.tpl)
 *   - stroke-width: 0.5 for levels 2-3 (province and PDZ tiers share a weight),
 *     1/level below that
 *   - stroke-dasharray: set by borderStyle config or ParsedYearCell hierarchy
 *     default (district=double, region=dashed, zone=dotted, faction/capital=solid)
 *   - fill: none
 *   - Used for: region/march boundaries (display === 'regions', levels 1+)
 *
 * @param level The level of the border hierarchy (0 = faction, 1 = district,
 *   2 = region, 3 = zone, 4+ = capital)
 * @param borderSections The border sections for this level
 * @param factionRegistry The factionKey->faction map of all top-level factions
 * @param theme The render color theme
 * @param renderCurves Whether to render bezier curves (if available) or only straight lines
 * @param borderStyle Optional config override: 'solid' | 'double' | 'dashed' | 'dotted'
 */
export function renderRegionalBorders(
  level: number,
  borderSections: Array<BorderSection>,
  factionRegistry: FactionRegistry,
  theme: 'light' | 'dark',
  renderCurves = false,
  borderStyle?: 'solid' | 'double' | 'dashed' | 'dotted',
) {
  const templatePath = path.join(__dirname, '../templates/', theme);
  const layerTemplate = new TextTemplate('element-group.svg.tpl', templatePath);
  const edgeTemplate = new TextTemplate('regional-border-section.svg.tpl', templatePath);
  const cssTemplate = new TextTemplate('regional-border-section.css.tpl', templatePath);
  const factionCssTemplate = new TextTemplate('regional-border-section-faction.css.tpl', templatePath);
  const borderStyleResolved = borderStyleForConfig(borderStyle, level);
  let borderSectionsMarkup = '';
  // When double border is active at level 1 (district/march borders), omit the
  // base stroke and stroke-width declarations. CSS class rules override inline
  // presentation attributes, so leaving them in would force every one of the
  // three double-border strokes to the same black 1/level width instead of the
  // faction-colored 2px / 1px cutout / 0.5px pattern set inline below.
  const includeBaseStrokeProps = !borderStyleResolved.double || level !== 1;
  // Province / prefecture / operational area (level 2) and PDZ / combat
  // region qualifier (level 3) share the same border weight. Deeper levels
  // keep thinning out.
  const baseStrokeWidth = level >= 2 ? 0.5 : 1 / level;
  let css = cssTemplate.replace({
    level,
    strokeWidth: baseStrokeWidth,
    strokeDasharray: borderStyleResolved.dasharray,
  });
  if (!includeBaseStrokeProps) {
    // The template hardcodes `stroke: #000`, so remove both declarations from
    // the generated rule rather than relying on token removal. `fill: none`
    // and `stroke-dasharray` are kept.
    css = css.replace(/\bstroke:\s*#000;\s*/g, '').replace(/\bstroke-width:\s*[^;]+;\s*/g, '');
  }
  // Masks used to cut the transparent gap out of double borders. A mask is
  // needed (rather than a background-colored middle stroke) because the gap
  // must show whatever is underneath: white over a dark theme looks wrong and
  // a background-colored gap paints over territory fills of other colors.
  let doubleBorderDefs = '';
  let doubleBorderMaskIndex = 0;
  borderSections.forEach((borderSection) => {
    const factionKey = borderSection.affiliation1.split(',').shift() || EMPTY_FACTION;
    const factionColor = sanitizeCssColor(factionRegistry.get(factionKey)?.color || '#000');
    css += factionCssTemplate.replace({
      level,
      faction: factionKey,
      color: factionColor,
    });
    const sectionPath = generateSectionPath(borderSection, renderCurves);
    const baseAttrs = {
      d: sectionPath,
      css_class: `border-section ${factionKey}`,
      transform: '',
      borderLevel: level,
    };
    if (borderStyleResolved.double) {
      // Two strokes + transparency: a 1px stroke (same overall width as a
      // faction border) masked by a 0.5px center line, leaving two 0.25px
      // bands with a genuinely transparent gap between them.
      const maskId = `regional-border-double-mask-${level}-${doubleBorderMaskIndex++}`;
      doubleBorderDefs +=
        `<mask id="${maskId}" maskUnits="userSpaceOnUse" ` +
        `x="-100000" y="-100000" width="200000" height="200000">` +
        `<path d="${sectionPath}" fill="none" stroke="#fff" stroke-width="1" />` +
        `<path d="${sectionPath}" fill="none" stroke="#000" stroke-width="0.5" />` +
        `</mask>`;
      borderSectionsMarkup += `<g mask="url(#${maskId})">${edgeTemplate.replace({
        ...baseAttrs,
        stroke: factionColor,
        strokeWidth: '1px',
      })}</g>`;
    } else {
      // Single stroke: CSS class sets color, presentation attribute sets width
      borderSectionsMarkup += edgeTemplate.replace({
        ...baseAttrs,
        stroke: factionColor,
        strokeWidth: `${baseStrokeWidth}px`,
      });
    }
  });
  const markup =
    layerTemplate.replace({
      name: 'regional-borders-layer',
      id: `regional-borders-level-${level}`,
      css_class: `regional-borders level-${level}`,
      content:
        (doubleBorderDefs ? `<defs>${doubleBorderDefs}</defs>` : '') + borderSectionsMarkup,
    });
  if (markup.trim()) {
    return {
      css,
      markup,
      //   : layerTemplate.replace({
      //   name: 'border-sections-layer',
      //   id: 'border-sections-layer',
      //   css_class: 'border-sections',
      //   content: markup,
      // }),
    };
  }
  return {
    css: '',
    markup: '',
  };
}
