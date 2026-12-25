const DISCORD_TEXT_LIMIT = 2000;
const PREFERRED_BREAK_RATIO = 0.75;

function findChunkEnd(content, limit) {
  let end = limit;
  const preferredBreak = Math.floor(limit * PREFERRED_BREAK_RATIO);
  let breakIndex = -1;

  for (let index = end - 1; index >= preferredBreak; index -= 1) {
    if (/\s/.test(content[index])) {
      breakIndex = index;
      break;
    }
  }

  if (breakIndex > 0) {
    end = breakIndex;
  }

  if (end > 1 && /[\uD800-\uDBFF]/.test(content[end - 1])) {
    end -= 1;
  }

  return end;
}

function splitDiscordContent(content, limit = DISCORD_TEXT_LIMIT) {
  if (typeof content !== 'string' || !Number.isInteger(limit) || limit < 1) {
    return [content];
  }

  const chunks = [];
  let remaining = content;

  while (remaining.length > limit) {
    const end = findChunkEnd(remaining, limit);
    chunks.push(remaining.slice(0, end));
    remaining = remaining.slice(end);
  }

  if (remaining.length > 0 || chunks.length === 0) {
    chunks.push(remaining);
  }

  return chunks;
}

async function sendInitialMessage(target, content) {
  if (target?.deferred && typeof target.editReply === 'function') {
    try {
      return await target.editReply(content);
    } catch (error) {
      const tokenExpired = [10015, 50027].includes(error?.code);
      if (!tokenExpired || typeof target.channel?.send !== 'function') throw error;

      // Slash command replies expire after 15 minutes, which long AI tasks can exceed.
      return target.channel.send(content);
    }
  }

  if (typeof target?.reply === 'function') {
    let result;
    try {
      result = await target.reply(content);
    } catch (error) {
      const referenceError = error?.code === 50035 && error?.rawError?.errors?.message_reference;
      if (!referenceError || typeof target.channel?.send !== 'function') {
        throw error;
      }

      // The referenced prompt may have been deleted while AI tools were running.
      return target.channel.send(content);
    }
    if (result?.id) {
      return result;
    }

    if (typeof target.fetchReply === 'function') {
      return target.fetchReply();
    }

    return null;
  }

  if (typeof target?.send === 'function') {
    return target.send(content);
  }

  throw new Error('Target does not support sending Discord messages.');
}

// Files are sent in the same message as the first part of the content.
async function sendDiscordContent(target, content, { files = [], limit = DISCORD_TEXT_LIMIT } = {}) {
  if (typeof content !== 'string') {
    return sendInitialMessage(target, content);
  }

  const chunks = splitDiscordContent(content, limit);
  const first = files.length ? { content: chunks[0], files } : chunks[0];
  let previousMessage = await sendInitialMessage(target, first);
  const channel = target?.channel || target;

  for (const chunk of chunks.slice(1)) {
    if (!previousMessage?.id || typeof channel?.send !== 'function') {
      throw new Error('Target cannot chain the remaining Discord message chunks.');
    }

    previousMessage = await channel.send({
      content: chunk,
      reply: { messageReference: previousMessage.id },
    });
  }

  return previousMessage;
}

module.exports = {
  DISCORD_TEXT_LIMIT,
  splitDiscordContent,
  sendDiscordContent,
};
