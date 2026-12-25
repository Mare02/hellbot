module.exports = {
  inputError: {
    noPrompt: 'Please provide a prompt.',
  },

  emptyState: {
    noResponseAI: 'No response found from the AI.',
    noResponseSummarize: 'No chat messages found.',
    noAttachmentInReply: 'Please reply to a message containing the image attachment.',
    noContentInReply: 'Please reply to a message that has text or an attachment.',
  },

  errorState: {
    commandError: 'There was an error executing this command, please contact server staff or owner.',
    apiError: 'There was an error fetching the data.',
    imageFlagged: 'The image service rejected this prompt. Please try a different one.',
    imageLimitReached: 'The daily image limit has been reached. Please try again tomorrow.',
    imageServiceBusy: 'The image service is busy. Please try again in a moment.',
    permissionError: 'There was an error, please check the bot permissions and try again.',
  },

  system: {
    noPermission: "You do not have permission to use this command.",
    ownerServerOnly: "This command can only be used in the owner's server.",
  },
}
