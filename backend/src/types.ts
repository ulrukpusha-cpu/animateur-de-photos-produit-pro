export type VideoType = 'rotation-360' | 'action' | 'unboxing' | 'before-after';
export type AmbianceType = 'corporate' | 'energetic' | 'luxury' | 'none';
export type DurationType = '5' | '10' | '15';

export interface ProductRequest {
  name: string;
  message: string;
  videoType: VideoType;
  ambiance: AmbianceType;
  duration: DurationType;
  imageBase64?: string;
}
