export type VideoType = 'rotation-360' | 'action' | 'unboxing' | 'before-after';
export type AmbianceType = 'corporate' | 'energetic' | 'luxury' | 'none';
export type DurationType = '5' | '10' | '15';

export interface ProductFormData {
  name: string;
  message: string;
  videoType: VideoType;
  ambiance: AmbianceType;
  duration: DurationType;
  image: string | null;
}

export interface GenerationStatus {
  step:
    | 'idle'
    | 'generating-preview'
    | 'submitting'
    | 'polling'
    | 'generating-video'
    | 'completed'
    | 'error';
  message: string;
}
