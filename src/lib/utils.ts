import * as implementation from '@/implementationConfig'
import { computed } from 'vue'
import escape from 'core-js/actual/regexp/escape'

type Facet = {
  name: string;
  count: number;
  alias?: string;
  subfacet?: Record<string, Facet>;
};


/* Create lookup table to get param name from bucket_name */
const bucket_to_param_lookup = computed<Array<{ key: string; value: string }>>((): Array<{ key: string; value: string }> => {
  const computeFacets = (
    facets: Record<string, Facet> = implementation.facet_key,
    topAlias?: string
  ): Array<{ key: string; value: string }> => {
    let arr: Array<{ key: string; value: string }> = [];
    for (const key in facets) {
      const facet = facets[key];
      if (!facet) continue
      const effectiveValue = topAlias ?? facet.alias ?? key;
      arr.push({ key, value: effectiveValue });
      if (facet.subfacet) {
        const newTopAlias = topAlias ?? facet.alias;
        arr = arr.concat(computeFacets(facet.subfacet, newTopAlias));
      }
    }
    return arr;
  };

  return computeFacets();
});

/* Generate lookup table to get the facet bucket name from the url parameter */
const param_to_bucket_lookup = computed<Array<{ key: string; value: string }>>((): Array<{ key: string; value: string }> => {
  const lookup: Array<{ key: string; value: string }> = [];

  const processFacets = (facets: Record<string, Facet>) => {
    for (const key in facets) {
      const facet = facets[key];
      if (!facet) continue
      if (facet.subfacet) {
        const subKeys = Object.keys(facet.subfacet);
        if (subKeys.length > 0) {
          const immediateSubfacetKey = subKeys[0];
          if (immediateSubfacetKey) {
            lookup.push({ key, value: immediateSubfacetKey });
          }
        }
        processFacets(facet.subfacet);
      }
    }
  };

  processFacets(implementation.facet_key);
  return lookup;
});

const _bucket_to_param_name = (facetKey: string): string => {
  const found = bucket_to_param_lookup.value.find(item => item.key === facetKey);
  return found ? found.value : '';
}

function _get_subfacet_bucket_name(facetKey: string): string | null {
  const found = param_to_bucket_lookup.value.find(item => item.key === facetKey);
  return found ? found.value : null;
}

const _find_facet_hierarchy = (facetKey: string, facets: Record<string, Facet> = implementation.facet_key, path: string[] = []): string[] | null => {
  for (const key in facets) {
    const facet = facets[key];
    if (!facet) continue

    // If the current key matches, return the path + key
    if (key === facetKey) {
      return [...path, key];
    }

    // If subfacet exists, recursively search deeper
    if (facet.subfacet) {
      const foundPath = _find_facet_hierarchy(facetKey, facet.subfacet, [...path, key]);
      if (foundPath) return foundPath;
    }
  }

  return null; // Key not found
};

const _is_hierarchical = (searchKey: string, facets: Record<string, Facet> = implementation.facet_key): boolean => {
  for (const key in facets) {
    const facet = facets[key];
    if (!facet) continue

    // If searchKey matches the key or alias, return whether it has a subfacet
    if (key === searchKey || facet.alias === searchKey) {
      return !!facet.subfacet; // Converts subfacet existence to boolean
    }

    // If subfacet exists, recursively search deeper
    if (facet.subfacet && _is_hierarchical(searchKey, facet.subfacet)) {
      return true;
    }
  }

  return false; // If not found, return false
};


function _params_to_query_structure(param_array: { key: string; value: string }[]) {
  const result: Record<string, string[]> = {};
  param_array.forEach((item) => {
    const existing = result[item.key]
    if (existing) {
      existing.push(item.value);
    } else {
      result[item.key] = [item.value];
    }
  });
  return result
}

function _facet_counts(facet_fields: Record<string, (string | number)[]>): Record<string, { val: string; count: number }[]> {
  const result: Record<string, { val: string; count: number }[]> = {}
  for (const [facetName, facetPairs] of Object.entries(facet_fields)) {
    result[facetName] = []
    for (let i = 0; i < facetPairs.length; i += 2) {
      result[facetName].push({ val: facetPairs[i] as string, count: facetPairs[i + 1] as number })
    }
  }
  return result
}

function _prefixes_bucket_name(bucketName: string): string {
  return bucketName.replace(/-(\d+)$/, '-prefixes-$1')
}

const cancel_link = (keyToRemove: string, valueToRemove: string, all_params: { key: string; value: string }[]): Record<string, string[]> => {
  const child_vals = new RegExp('^"*'+ escape(valueToRemove)+'::.*$')
  const filteredArr0 = all_params.filter(
    (item) => !(item.key === keyToRemove && item.value.replace(/(^"|"$)/g, '') === valueToRemove.replace(/(^"|"$)/g, '') ||
      child_vals.test(item.value.replace(/(^"|"$)/g, ''))
      )
  );

  const keysToRemove = new Set<string>();

  for (const [conditionKey, dependentKeys] of Object.entries(implementation.exclusion_rules)) {
    const conditionEntry = filteredArr0.find(entry => entry.key === conditionKey.replace(/_/g, '-'));
    const isMissingOrEmpty = !conditionEntry || !conditionEntry.value?.trim();

    if (isMissingOrEmpty) {
      dependentKeys.forEach(key => keysToRemove.add(key));
    }
  }

  for (const rule of implementation.advanced_exclusions) {
    const allRequiredPresent = rule.requiredKeys.every(key =>
      filteredArr0.some(e => e.key === key && e.value?.trim())
    );

    if (!allRequiredPresent) {
      const target = filteredArr0.find(e => e.key === rule.targetKey);
      if (
        target &&
        (!rule.targetValueEquals || target.value === rule.targetValueEquals)
      ) {
        keysToRemove.add(rule.targetKey);
      }
    }
  }

  const filteredArr = filteredArr0.filter(entry => !keysToRemove.has(entry.key));

  // Remove date children.


  return _params_to_query_structure(filteredArr);
};

function _is_equal_to(variable: string | string[] | null, targetValue: string): boolean {
  return (typeof variable === "string" && variable === targetValue) ||
    (Array.isArray(variable) && variable.length === 1 && variable[0] === targetValue) ||
    (variable === null && targetValue === "");
}

function _get_first_value(param: unknown): string | null {
  let result: string = ''
  if (Array.isArray(param)) {
    result= String(param[0]);
  } else {
    result = String(param)
  }
  return result
}

function _query_param_sort(key: string) {
  /* Sort facet params by facet title (if facet) or param name (if search term).
     Search terms are prefixed with 000_ to ensure they come first in the search
     terms display
   */
  const facetName = implementation.facet_key[key]?.name
  return facetName ?? "000_"+key
}

function _tracer_bullet(msg: string): void {
  if (implementation.debug) { console.log(msg)}
}

export { _bucket_to_param_name, _get_subfacet_bucket_name, _find_facet_hierarchy, _is_hierarchical, _params_to_query_structure, _facet_counts, _prefixes_bucket_name, cancel_link, _is_equal_to, _get_first_value, _query_param_sort, _tracer_bullet};
