const { ComponentType } = require('discord.js');

function readComponent(component) {
  if (component.type === ComponentType.TextDisplay) return component.content;
  if (component.type === ComponentType.Button) {
    // Only links say something. A link button may have just an emoji and no label.
    return component.url ? [component.label, component.url].filter(Boolean).join(': ') : [];
  }
  return [...(component.components || []), component.accessory].filter(Boolean).flatMap(readComponent);
}

// Components V2 messages keep their text in components and have no content or embeds.
function getComponentText(components = []) {
  return components.flatMap(readComponent).join('\n');
}

// Read forwarded snapshots locally; their original author is not included by Discord.
function getMessageContent(message) {
  const parts = message ? [message, ...(message.messageSnapshots?.values?.() || [])] : [];
  const attachments = new Map();

  for (const part of parts) {
    for (const attachment of part.attachments?.values?.() || []) {
      attachments.set(attachment.id || attachment.url, attachment);
    }
  }

  return {
    content: parts.flatMap(part => [part.content, getComponentText(part.components)])
      .filter(content => typeof content === 'string' && content.trim())
      .join('\n'),
    embeds: parts.flatMap(part => part.embeds || []),
    attachments: [...attachments.values()],
  };
}

module.exports = { getMessageContent, getComponentText };
