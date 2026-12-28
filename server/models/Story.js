// models/Story.js
import mongoose from 'mongoose';

const storySchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: ['image', 'video', 'text'], default: 'text' },
    content: { type: String, required: true }, // image URL or text
    caption: { type: String, default: '' },
    backgroundColor: { type: String, default: '#000000' }, // for text stories
    viewers: [
      {
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        viewedAt: { type: Date, default: Date.now },
      },
    ],
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000), // 24h
    },
  },
  { timestamps: true }
);

// TTL index — auto-delete expired
storySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
storySchema.index({ userId: 1, createdAt: -1 });

export default mongoose.model('Story', storySchema);