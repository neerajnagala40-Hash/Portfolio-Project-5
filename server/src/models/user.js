import mongoose from 'mongoose';
import passwordPlugin from './plugins/password.js';
import toJsonPlugin from './plugins/to-json.js';
import { emailField } from './shared.js';

const userSchema = new mongoose.Schema({
  name: { type: String, required: [true, 'Name is required'], trim: true, minlength: 2, maxlength: 60 },
  // unique builds an index: the database, not only the code, refuses a second
  // account with the same address (two simultaneous sign-ups can't both win).
  email: { ...emailField, unique: true }
}, { timestamps: true });

userSchema.plugin(passwordPlugin);
userSchema.plugin(toJsonPlugin);

// What other people may see about a user (on a board, in a member list).
userSchema.methods.toPublic = function toPublic() {
  return { id: String(this._id), name: this.name, email: this.email };
};

export const User = mongoose.models.User || mongoose.model('User', userSchema);
