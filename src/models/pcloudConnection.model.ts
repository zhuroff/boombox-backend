import { InferSchemaType, model, Schema, Types } from 'mongoose'

const schema = new Schema({
  accessToken: {
    type: String,
    required: true
  },
  apiHostname: {
    type: String,
    required: true
  },
  locationId: {
    type: Number
  }
})

export type PCloudConnectionDocument = InferSchemaType<typeof schema> & { _id: Types.ObjectId }

export const PCloudConnection = model<PCloudConnectionDocument>('pcloudconnections', schema)
