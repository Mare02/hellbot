import { Avatar } from '@mantine/core';

export default function BotAvatar({ bot, size }) {
  return (
    <Avatar src={bot?.profileImageUrl || bot?.profile_image_url} radius="xl" size={size} flex="none">
      H
    </Avatar>
  );
}
