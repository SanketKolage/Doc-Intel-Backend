import { Schema, model, Document, Types } from 'mongoose';
import bcrypt from 'bcryptjs';

export interface IUserPreferences {
  communicationStyle: 'friendly' | 'formal' | 'assertive' | 'empathetic' | 'balanced';
  riskTolerance: 'low' | 'medium' | 'high';
  preferredTone: string;
  timezone: string;
}

export interface IUser extends Document {
  _id: Types.ObjectId;
  name: string;
  email: string;
  password: string;
  role: 'user' | 'admin';
  isEmailVerified: boolean;
  disabled?: boolean;
  preferences: IUserPreferences;
  refreshTokens: string[];
  passwordResetTokenHash?: string;
  passwordResetExpiresAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  comparePassword(candidate: string): Promise<boolean>;
}

const userPreferencesSchema = new Schema<IUserPreferences>(
  {
    communicationStyle: {
      type: String,
      enum: ['friendly', 'formal', 'assertive', 'empathetic', 'balanced'],
      default: 'balanced',
    },
    riskTolerance: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
    preferredTone: { type: String, default: 'balanced' },
    timezone: { type: String, default: 'UTC' },
  },
  { _id: false }
);

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Invalid email address'],
    },
    password: { type: String, required: true, minlength: 8, select: false },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    isEmailVerified: { type: Boolean, default: false },
    disabled: {type:Boolean,default:false},
    preferences: { type: userPreferencesSchema, default: () => ({}) },
    refreshTokens: { type: [String], default: [], select: false },
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpiresAt: { type: Date, select: false },
  },
  { timestamps: true }
);

userSchema.pre('save', async function hashPassword(next) {
  if (!this.isModified('password')) return next();
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.comparePassword = async function comparePassword(
  candidate: string
): Promise<boolean> {
  return bcrypt.compare(candidate, this.password);
};

userSchema.set('toJSON', {
  transform: (_doc, ret) => {
    const obj = ret as unknown as Record<string, unknown>;
    delete obj.password;
    delete obj.refreshTokens;
    delete obj.passwordResetTokenHash;
    delete obj.passwordResetExpiresAt;
    delete obj.__v;
    return obj;
  },
});

export const User = model<IUser>('User', userSchema);
