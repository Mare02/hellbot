// Keeps grouped tools out of requests until the model asks for them.
function createToolLoader(toolDefinitions, toolGroups) {
  const enabledNames = new Set(toolDefinitions.map((tool) => tool.function.name));
  const groups = new Map(
    Object.entries(toolGroups)
      .map(([group, names]) => [group, names.filter((name) => enabledNames.has(name))])
      .filter(([, names]) => names.length)
  );
  const groupByTool = new Map(
    [...groups].flatMap(([group, names]) => names.map((name) => [name, group]))
  );
  const loaded = new Set();

  function load({ groups: requested } = {}) {
    if (!Array.isArray(requested) || !requested.length || requested.some((group) => !groups.has(group))) {
      throw new Error(`Provide one or more of these groups: ${[...groups.keys()].join(', ')}.`);
    }
    requested.forEach((group) => loaded.add(group));
    return { success: true, availableTools: requested.flatMap((group) => groups.get(group)) };
  }

  return {
    definition: {
      type: 'function',
      function: {
        name: 'load_tools',
        description: `Load Discord server management tools before using them. Load every group the whole request needs in one call; the tools become callable in your next turn. Groups and their tools:\n${[...groups]
          .map(([group, names]) => `- ${group}: ${names.join(', ')}`)
          .join('\n')}`,
        parameters: {
          type: 'object',
          properties: {
            groups: { type: 'array', items: { type: 'string', enum: [...groups.keys()] } },
          },
          required: ['groups'],
        },
      },
    },
    load,
    hiddenGroup(name) {
      const group = groupByTool.get(name);
      return group && !loaded.has(group) ? group : null;
    },
    visibleDefinitions: () =>
      toolDefinitions.filter((tool) => {
        const group = groupByTool.get(tool.function.name);
        return !group || loaded.has(group);
      }),
  };
}

module.exports = { createToolLoader };
