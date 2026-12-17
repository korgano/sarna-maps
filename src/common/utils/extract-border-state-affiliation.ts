import { CAPITAL_LEVELS } from '../capital-levels';

const BORDER_STATE_REGEX = /^([A-Za-z0-9\-]+)\s*(\(([^)]+)\))?/i;

/**
 * Removes capital qualifier tokens (e.g. "Region Capital", "District Capital",
 * "National Capital") from an affiliation hierarchy while keeping the
 * separators between the remaining tokens. Both `,` (v1) and `|` (v3) are
 * supported, and separators inside parentheses (disputed `D(LC,DC)`) are not
 * treated as token boundaries.
 */
function stripCapitalQualifiers(affiliation: string): string {
  const tokens: Array<string> = [];
  const separators: Array<string> = [];
  let depth = 0;
  let current = '';
  for (const char of affiliation) {
    if (char === '(') depth++;
    else if (char === ')' && depth > 0) depth--;
    if (depth === 0 && (char === ',' || char === '|')) {
      tokens.push(current);
      separators.push(char);
      current = '';
    } else {
      current += char;
    }
  }
  tokens.push(current);

  const kept: Array<{ token: string; separator: string }> = [];
  tokens.forEach((token, index) => {
    if (CAPITAL_LEVELS[token.trim().toLowerCase()]) return;
    kept.push({ token: token.trim(), separator: index > 0 ? separators[index - 1] : '' });
  });

  return kept
    .map((entry, index) => (index === 0 ? entry.token : entry.separator + entry.token))
    .join('');
}

/**
 * From a potentially lengthy, multi-part affiliation string, this function extracts only the main
 * border state affiliation.
 *
 * @param fullAffiliation The full affiliation string
 * @param ignoredAffiliations The affiliations to ignore (and return empty strings for instead)
 * @param parseHiddenSystemsAs What to do with hidden systems: Ignore them completely, return only the faction, or return the full affiliation string
 * @param levels How many levels of affiliation to include in the resulting string
 * @param removeCapitalTokens Whether to remove the part of the affiliation denoting capital systems
 * @returns The state affiliation, or empty string for systems that are irrelevant for state borders
 */
export function extractBorderStateAffiliation(
  fullAffiliation: string,
  ignoredAffiliations = ['', 'A', 'U'],
  parseHiddenSystemsAs: 'ignore' | 'faction' | 'full' = 'ignore',
  levels = 1,
  removeCapitalTokens = false,
) {
  if (removeCapitalTokens) {
    fullAffiliation = stripCapitalQualifiers(fullAffiliation);
  }

  // always evaluate the first level
  const [, stateAff, , additionalAff] = (fullAffiliation || '')
    .trim()
    .match(BORDER_STATE_REGEX) || [];

  const result: Array<string> = [];

  if (ignoredAffiliations.includes(stateAff) || (additionalAff === 'H' && parseHiddenSystemsAs === 'ignore')) {
    result.push('');
  } else if (stateAff === 'D') {
    // disputed systems
    if (additionalAff) {
      result.push([stateAff, ...additionalAff.split(',')].join('-'));
    } else {
      result.push(stateAff);
    }
  } else if (additionalAff === 'H') {
    result.push(parseHiddenSystemsAs === 'faction' ? stateAff : stateAff + '(H)');
  } else if (additionalAff) {
    result.push(additionalAff);
  } else {
    result.push(stateAff);
  }

  // get additional levels, if requested.
  // v3 CSV era cells use '|' as the hierarchy separator (e.g. 'LC|Tamar Pact|Tamar Domains'),
  // while legacy XLSX cells use ',' (e.g. 'LC,Protectorate of Donegal,District of Donegal').
  // Accept both so multi-level borders (district/region/zone) work regardless of source format.
  const allAffiliations = fullAffiliation.replace(BORDER_STATE_REGEX, '').split(/[|,]/);
  for (let currentLevel = 1; currentLevel < levels; currentLevel++) {
    if (allAffiliations.length > currentLevel) {
      result.push(allAffiliations[currentLevel]);
    }
  }

  return result.join(',');
}
