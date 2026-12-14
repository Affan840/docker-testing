import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const itemSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    value: { type: Schema.Types.Mixed, required: true },
    sentinel: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export type ItemDocument = InferSchemaType<typeof itemSchema>;

export const ItemModel: mongoose.Model<ItemDocument> =
  (mongoose.models.Item as mongoose.Model<ItemDocument> | undefined) ??
  mongoose.model<ItemDocument>('Item', itemSchema);
