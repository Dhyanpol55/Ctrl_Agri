export interface StoreUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: 'farmer' | 'agronomist' | 'admin';
  preferredLanguage: string;
  lowDataMode: boolean;
  communityConsent: boolean;
}
