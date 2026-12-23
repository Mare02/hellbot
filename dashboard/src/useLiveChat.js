import { useEffect, useState } from 'react';

const RECONNECT_MS = 3000;

function replaceMessage(messages, message) {
  return messages.some(({ id }) => id === message.id)
    ? messages.map((item) => (item.id === message.id ? message : item))
    : [...messages, message];
}

// Follows one chat over server-sent events. Every connection starts with the full chat, so nothing
// is missed after a break.
export function useLiveChat(chatId, enabled, onDeleted) {
  const [chat, setChat] = useState(null);
  const [connected, setConnected] = useState(true);

  useEffect(() => {
    if (!chatId || !enabled) return undefined;
    let source;
    let timer;

    function connect() {
      clearTimeout(timer);
      source = new EventSource(`/api/chats/${chatId}/events`);
      source.addEventListener('state', (event) => {
        setConnected(true);
        setChat(JSON.parse(event.data));
      });
      source.addEventListener('message', (event) => {
        const message = JSON.parse(event.data);
        setChat((current) =>
          current?.id === message.chatId
            ? { ...current, messages: replaceMessage(current.messages, message) }
            : current
        );
      });
      source.addEventListener('deleted', () => {
        source.close();
        onDeleted(chatId);
      });
      source.addEventListener('error', () => {
        setConnected(false);
        // The browser stops retrying after an HTTP error, such as one from the proxy during a deploy.
        if (source.readyState === EventSource.CLOSED) timer = setTimeout(connect, RECONNECT_MS);
      });
    }

    function reconnectWhenVisible() {
      if (document.visibilityState === 'visible' && source.readyState === EventSource.CLOSED) connect();
    }

    connect();
    document.addEventListener('visibilitychange', reconnectWhenVisible);
    return () => {
      document.removeEventListener('visibilitychange', reconnectWhenVisible);
      clearTimeout(timer);
      source.close();
      setConnected(true);
    };
  }, [chatId, enabled, onDeleted]);

  return { chat: chat?.id === chatId ? chat : null, connected };
}
