import yaml, os, re, sys

base = os.getcwd()
with open('manifest.yml') as f:
    m = yaml.safe_load(f)

errors, warnings = [], []

# --- top-level structure ---
for key in ('modules', 'permissions', 'app', 'resources'):
    if key not in m:
        errors.append(f'missing top-level key: {key}')
app = m.get('app', {})
if app.get('runtime', {}).get('name') not in ('nodejs22.x', 'nodejs24.x'):
    errors.append(f"bad runtime: {app.get('runtime', {}).get('name')}")
if not str(app.get('id', '')).startswith('ari:cloud:ecosystem::app/'):
    errors.append('app.id is not an app ARI')
elif '00000000-0000-0000-0000-000000000000' in str(app.get('id')):
    warnings.append('app.id is still the placeholder — forge register (after login) must fill it')

# --- resources exist on disk ---
resources = {r['key']: r['path'] for r in m.get('resources', [])}
for key, path in resources.items():
    if not os.path.exists(os.path.join(base, path)):
        errors.append(f'resource {key}: path does not exist: {path}')

# --- function handlers exist in src/index.js ---
index_src = open('src/index.js').read()
for fn in m.get('modules', {}).get('function', []):
    handler = fn.get('handler', '')
    if not handler.startswith('index.'):
        errors.append(f"function {fn.get('key')}: unexpected handler {handler}")
        continue
    name = handler.split('.', 1)[1]
    if name == 'handler':
        if 'export const handler' not in index_src and 'export { handler' not in index_src:
            errors.append('index.js does not export `handler`')
    elif f'export async function {name}' not in index_src and f'export function {name}' not in index_src:
        errors.append(f'index.js does not export function `{name}` (handler for {fn.get("key")})')

# --- resolver functions referenced by UI modules ---
for mod in ('jira:issuePanel', 'jira:projectPage', 'confluence:macro'):
    for item in m.get('modules', {}).get(mod, []):
        res_key = item.get('resource')
        if res_key not in resources:
            errors.append(f'{mod} {item.get("key")}: unknown resource {res_key}')
        fn = (item.get('resolver') or {}).get('function')
        if fn not in [f.get('key') for f in m.get('modules', {}).get('function', [])]:
            errors.append(f'{mod} {item.get("key")}: resolver function {fn} not declared')
        if item.get('render') != 'native':
            errors.append(f'{mod} {item.get("key")}: render must be native for UI Kit 2')

# --- rovo:agent wiring ---
agents = m.get('modules', {}).get('rovo:agent', [])
actions = {a['key'] for a in m.get('modules', {}).get('action', [])}
functions = {f['key'] for f in m.get('modules', {}).get('function', [])}
for ag in agents:
    if len(ag.get('name', '')) > 30:
        errors.append(f"rovo:agent name exceeds 30 chars: {ag['name']}")
    prompt = ag.get('prompt', '')
    if prompt.startswith('resource:'):
        rk, _, fp = prompt[len('resource:'):].partition(';')
        if rk not in resources:
            errors.append(f"rovo:agent prompt resource {rk} not declared")
        elif not os.path.exists(os.path.join(base, resources[rk], fp)):
            errors.append(f"rovo:agent prompt file missing: {resources[rk]}/{fp}")
    for a in ag.get('actions', []):
        if a not in actions:
            errors.append(f"rovo:agent references unknown action {a}")
for a in m.get('modules', {}).get('action', []):
    if a.get('function') not in functions:
        errors.append(f"action {a['key']}: function {a.get('function')} not declared")
    if a.get('actionVerb') not in ('GET', 'CREATE', 'UPDATE', 'DELETE', 'TRIGGER'):
        errors.append(f"action {a['key']}: bad actionVerb {a.get('actionVerb')}")

# --- graph:connector wiring ---
for c in m.get('modules', {}).get('graph:connector', []):
    for icon in ('light', 'dark'):
        ref = (c.get('icons') or {}).get(icon, '')
        if ref.startswith('resource:'):
            rk, _, fp = ref[len('resource:'):].partition(';')
            if rk not in resources or not os.path.exists(os.path.join(base, resources[rk], fp)):
                errors.append(f"graph:connector icon {icon} file missing: {ref}")
    occ = ((c.get('datasource') or {}).get('onConnectionChange') or {}).get('function')
    if occ not in functions:
        errors.append(f"graph:connector onConnectionChange function {occ} not declared")
    if 'atlassian:document' not in (c.get('objectTypes') or []):
        errors.append('graph:connector must declare atlassian:document objectTypes')

# --- scopes sanity ---
scopes = m.get('permissions', {}).get('scopes', [])
if len(scopes) > 50:
    errors.append(f'too many scopes: {len(scopes)}')
for bad in ('read:graph:teamwork', 'write:graph:teamwork', 'read:graph:jira', 'read:graph:confluence'):
    if bad in scopes:
        errors.append(f'retired/invalid scope present: {bad}')
if 'storage:app' not in scopes:
    warnings.append('no storage:app scope (KVS needs it)')

print(f'scopes ({len(scopes)}): {", ".join(scopes)}')
print(f'resources: {len(resources)}  functions: {len(functions)}  actions: {len(actions)}')
for w in warnings:
    print('WARN:', w)
if errors:
    print('ERRORS:')
    for e in errors:
        print(' -', e)
    sys.exit(1)
print('MANIFEST OK')
