<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import { stringifyQuery } from 'vue-router'
import escape from 'core-js/actual/regexp/escape'
import { _bucket_to_param_name, _get_subfacet_bucket_name, _params_to_query_structure, _facet_counts, _prefixes_bucket_name, cancel_link, _query_param_sort, _tracer_bullet } from '@/lib/utils';
import * as implementation from '@/implementationConfig'

const props = defineProps({
  facet: { type: Object as () => { val: string; count: number }, required: true },
  param_name: { type: String, required: true },
  params: {type: Array as () => { key: string; value: string }[], required: true},
  current_selections: {type: Array as () => string[], required: true},
  subfacets: { type: Object, required: true },
  is_subgroup: { type: Boolean, required: true },
})

const current_subfacet_selections = computed<string[]>(() => props.params
  .filter((item: { key: string; value: string }) => facet_name.value === item.key)
  .map((item: { key: string; value: string }) => item.value))

const is_selected = computed<boolean>(() => {
  const value: string = props.facet.val
  return (current_subfacet_selections.value.some(
      (e: string) => {
        const para_val: string = String(e).replaceAll(/^"(.+?)"$/g, '$1')
        const re = new RegExp("^"+ escape(value) +'::')

        return para_val == value || re.test(para_val)
      }
    ))
  })

const new_facet_params = computed<Record<string, string[]>>(() => {
  //console.log(facet_name.value)
  const param_array: { key: string; value: string }[] = [...props.params]
  param_array.push({key: facet_name.value, value: props.facet.val})

  param_array.sort((a, b) => {
    // First compare by key
    const keyComparison = _query_param_sort(a.key).localeCompare(_query_param_sort(b.key));
    if (keyComparison !== 0) return keyComparison;

    // If keys are the same, compare by value
    return a.value.localeCompare(b.value);
  });

  const result: Record<string, string[]>  = _params_to_query_structure(param_array)
  result['page'] = ['1']
  return result
})

const subgroupName = computed<string | null>(() => _get_subfacet_bucket_name(props.param_name) );
const facet_name = computed(() =>  _bucket_to_param_name(props.param_name))

type FacetBuckets = Record<string, { val: string; count: number }[]>

/* Children fetched on expanding a value that isn't selected. The selected path's
   children arrive with the results. */
const loaded = ref<FacetBuckets | null>(null)
const children_source = computed<FacetBuckets>(() => loaded.value ?? props.subfacets as FacetBuckets)

// A result in other values too brings their children, so keep only this value's
const children = computed<{ val: string; count: number }[]>(() => {
  if (!subgroupName.value) return []
  const prefix = props.facet.val + '::'
  return (children_source.value[subgroupName.value] ?? []).filter(subfacet => subfacet.val.startsWith(prefix))
})

const has_children = computed<boolean>(() => {
  if (!subgroupName.value) return false
  const parents = (props.subfacets as FacetBuckets)[_prefixes_bucket_name(subgroupName.value)] ?? []
  return children.value.length > 0 || parents.some(parent => parent.val === props.facet.val)
})

// null until the user toggles, so the selected path opens by default
const open = ref<boolean | null>(null)
const is_expanded = computed<boolean>(() => open.value ?? (is_selected.value && children.value.length > 0))
const is_loading = ref<boolean>(false)
let load_id = 0

watch(() => props.params, () => {
  load_id++
  loaded.value = null
  open.value = null
  is_loading.value = false
})

async function toggle(): Promise<void> {
  if (is_expanded.value) {
    open.value = false
  } else if (children.value.length) {
    open.value = true
  } else {
    await load_children()
  }
}

/* Filtering on the value, without selecting it, makes the search API return its children */
async function load_children(): Promise<void> {
  const request = ++load_id
  is_loading.value = true
  const query = _params_to_query_structure([
    ...props.params,
    { key: facet_name.value, value: props.facet.val },
    { key: 'rows', value: '0' },
  ])
  try {
    const response = await fetch(implementation.api_url + '/items?' + stringifyQuery(query), {
      method: 'GET',
      mode: 'cors',
      credentials: 'include',
    })
    if (!response.ok) throw new Error('Invalid response')
    const data = await response.json()
    if (request !== load_id) return
    loaded.value = _facet_counts(data.facet_counts.facet_fields)
    open.value = children.value.length > 0
  } catch (error) {
    _tracer_bullet(error instanceof Error ? error.message : String(error))
  } finally {
    if (request === load_id) is_loading.value = false
  }
}


const name = computed(() => {
  const splitVal = props.facet.val.split('::').slice(-1)[0]
  let value = splitVal ?? ''
  if (
    props.param_name == 'f1-year-month' &&
    /^(0[1-9]|1[0,1,2])$/.test(value)
  ) {
    const date = new Date(2009, parseInt(value, 10) - 1, 10) // 2009-11-10
    value = date.toLocaleString('default', { month: 'long' })
  }
  return value
})

</script>

<template>
  <li class="list-group-item facet-item">
    <div class="facet-row">
      <button
        type="button"
        class="col1 facet-toggle text-danger"
        :aria-expanded="is_expanded"
        :aria-label="(is_expanded ? 'Hide ' : 'Show ') + 'values within ' + name"
        :disabled="is_loading"
        @click="toggle"
        v-if="has_children"
      >
        <i :class="['fa', is_expanded ? 'fa-minus-square' : 'fa-plus-square']" aria-hidden="true"></i>
      </button>
      <router-link
        :to="{ name: 'search', query: cancel_link(facet_name, facet.val, params) }" class="d-flex justify-content-between align-items-center"
        v-if="is_selected"
      >
        <span class="col2"><i>{{ name }}</i></span>
        <span class="badge text-danger col3"><i class="fa fa-window-close" aria-hidden="true"></i></span>
      </router-link>
      <router-link :to="{ name: 'search', query: new_facet_params }" class="d-flex justify-content-between align-items-center" v-else>
        <span class="col2">{{ name }}</span>
        <span class="badge badge-info badge-pill col3">({{ props.facet.count }})</span>
      </router-link>
    </div>
  </li>

    <li class="list-group-item child-group" v-if="is_expanded && subgroupName">
      <ul class="facetSubGroup list-group">
        <facetItem
          v-for="sub in children"
          :facet="sub"
          :param_name="subgroupName"
          :params="params"
          :current_selections="current_subfacet_selections"
          :subfacets="children_source"
          :is_subgroup="true"
          :key="JSON.stringify(sub)"
        />
        </ul>
    </li>

</template>

<style scoped>
.dcpNew .facet table tr:nth-child(2n) {
  background-color: rgba(255, 255, 255, 0.8);
}

.dcpNew .facet table td {
  background-color: transparent;
}

.dcpNew .facet table td.col2 {
  padding-left: 5px;
}

.dcpNew .facet table td.col3 {
  text-align: right;
  padding-right: 5px;
}

.dcpNew .facet table td a {
  color: #506436;
}

.dcpNew .facet .material-icons {
  font-size: 1rem;
  vertical-align: bottom;
}

.dcpNew .facet tbody {
  border-top: none !important;
}

.dcpNew .facet table {
  border: none !important;
  border-collapse: collapse;
}
.dcpNew .facet .facetGroup .facetSubGroup table {
  width: 100%;
  border-top: none;
}
.dcpNew .facet .facetGroup .facetSubGroup {
  padding-left: 1em;
}


li {margin: 0 0 0.5rem 0}

/* ul > li:nth-child(odd) { background :#fafafa}
ul > li:nth-child(even) { background :#fafafa}*/

li.list-group-item a {
  display: flex;
}

.col1 {
  width: 18px;
  display: inline-block;
  max-width: 18px;
  margin-left: -18px
}

.facet-row {
  display: flex;
  align-items: baseline;
}

.facet-row > a {
  flex: 1 1 auto;
}

button.facet-toggle {
  flex: 0 0 18px;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  line-height: inherit;
  text-align: left;
  cursor: pointer;
}

button.facet-toggle:disabled {
  cursor: progress;
}

span.col2 {
  display: inline-block;
  max-width: 100%;
  flex-grow: 1;
  vertical-align: top;
  flex-basis: 0%;
}
span.col3 {color: rgb(23, 23, 23)}


</style>
