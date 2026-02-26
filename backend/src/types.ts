export type VideoType = 'rotation-360' | 'action' | 'unboxing' | 'before-after';
export type AmbianceType = 'corporate' | 'energetic' | 'luxury' | 'none';
export type DurationType = '5' | '8' | '15';

export interface ProductRequest {
  name: string;
  message: string;
  videoType: VideoType;
  ambiance: AmbianceType;
  duration: DurationType;
  imageBase64?: string;
}

export interface PreviewResponse {
  imageUrl: string;
}

export interface GenerateResponse {
  requestId: string;
  audioUrl: string | null;
}

export interface StatusResponse {
  status: 'IN_QUEUE' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
  videoUrl?: string;
  progress?: number;
  error?: string;
  logs?: Array<{ message: string; timestamp: string }>;
}
