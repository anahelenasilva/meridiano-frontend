export const MESSAGES = {
  SUCCESS: {
    ARTICLE_ARCHIVED: 'Article archived',
    ARTICLE_UNARCHIVED: 'Article restored',
    AUDIO_GENERATION_QUEUED: "Audio Summary queued. It will play on this page when it's ready.",
    FEEDBACK_SENT: 'Issue created',
    TRANSCRIPTION_MOVED: 'Video moved to',
  },

  ERROR: {
    CHANNEL_UPDATE: 'Error updating channel:',
    CHANNEL_CREATE: 'Error creating channel:',
    VIDEO_ADD: 'Error adding videos:',
    CATEGORY_CREATE: 'Error creating category:',
    CATEGORY_RENAME: 'Error renaming category:',
    CATEGORY_DELETE: 'Error deleting category:',
    LOADING_CATEGORIES: 'Error loading categories',
    CHANNEL_CATEGORIES_UPDATE: 'Error updating categories:',
    ARTICLE_ADD: 'Error adding article:',
    ARTICLE_DELETE: 'Error deleting article:',
    TRANSCRIPTION_DELETE: 'Error deleting transcription:',
    TRANSCRIPTION_MOVE: 'Error moving video:',
    GENERIC: 'An error occurred',
    LOADING_CHANNELS: 'Error loading channels',
    LOADING_TRANSCRIPTIONS: 'Error loading transcriptions',
    LOADING_ARTICLES: 'Error loading articles',
    LOADING_TRANSCRIPTION: 'Error loading transcription',
    LOADING_ARTICLE: 'Error loading article',
    ARTICLE_BOOKMARK: 'Error bookmarking article:',
    ARTICLE_UNBOOKMARK: 'Failed to remove bookmark:',
    ARTICLE_ARCHIVE: 'Error archiving article:',
    ARTICLE_UNARCHIVE: 'Failed to restore article:',
    LOGIN_REQUIRED: 'User not authenticated',
    LOGIN_FAILED: 'Invalid email or password',
    EMAIL_NOT_VERIFIED: 'Please verify your email before logging in',
    MARKDOWN_UPLOAD: 'Error uploading markdown file:',
    PRESIGNED_URL: 'Error getting upload URL:',
    AUDIO_GENERATION: 'Error generating audio:',
    AUDIO_GENERATION_FAILED: 'Audio generation failed',
    AUDIO_STATUS_CHECK: 'Error checking audio status:',
    FEEDBACK_RATE_LIMITED: 'You have sent a lot of feedback. Please try again later.',
    FEEDBACK_FAILED: 'Could not send your feedback. Please try again.',
  },

  VALIDATION: {
    NO_URLS: 'Please enter at least one video URL',
    SELECT_CHANNEL: 'Please select a channel',
    SELECT_FEED_PROFILE: 'Please select a feed profile',
    INVALID_FILE_TYPE: 'Please select a markdown (.md) file',
    SELECT_FILE: 'Please select a file to upload',
    CATEGORY_NAME_REQUIRED: 'Please enter a category name',
  },

  CONFIRM: {
    DELETE_TRANSCRIPTION: 'Are you sure you want to delete this transcription?',
    DELETE_CATEGORY: 'Delete this category? Channels assigned to it will keep their videos and transcriptions, only the category link is removed.',
  },

  INFO: {
    NO_CHANNELS: 'No channels found',
    NO_TRANSCRIPTIONS: 'No transcriptions found',
    NO_ARTICLES: 'No articles found',
    NO_CATEGORIES: 'No categories yet.',
  },

  AUDIO: {
    NOT_AVAILABLE_RETRY: 'No audio available. Generate or retry below.',
  },
} as const;
