import { Affix, Tooltip, UnstyledButton } from '@mantine/core';
import BotAvatar from './BotAvatar';
import './ChatBubble.css';

export default function ChatBubble({ ref, bot, onClick }) {
  return (
    <Affix position={{ bottom: 20, right: 20 }} zIndex={150}>
      <Tooltip label="Chat with Hellbot" position="left">
        <UnstyledButton ref={ref} className="chat-bubble" aria-label="Open chat" onClick={onClick}>
          <BotAvatar bot={bot} size={52} />
        </UnstyledButton>
      </Tooltip>
    </Affix>
  );
}
