// Lists the routes registered on an Express router as "METHOD /path" in
// OpenAPI style (":id" → "{id}"), so a test can compare them with the spec.
export function listRoutes(router, prefix = '') {
  const routes = [];
  for (const layer of router.stack) {
    if (!layer.route) continue;
    const path = (prefix + layer.route.path).replace(/\/$/, '') || '/';
    for (const method of Object.keys(layer.route.methods)) {
      if (method === '_all') continue;
      routes.push(`${method.toUpperCase()} ${path.replace(/:(\w+)/g, '{$1}')}`);
    }
  }
  return routes.sort();
}

export function listSpecRoutes(spec) {
  const routes = [];
  for (const [path, item] of Object.entries(spec.paths)) {
    for (const method of Object.keys(item)) {
      if (['get', 'post', 'put', 'patch', 'delete'].includes(method)) routes.push(`${method.toUpperCase()} ${path}`);
    }
  }
  return routes.sort();
}
