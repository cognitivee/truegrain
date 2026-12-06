import type { ComparisonCapture, ReferenceImage } from './media';

export type RootStackParamList = {
  Import: undefined;
  Camera: { reference?: ReferenceImage };
  Camera2: { reference?: ReferenceImage };
  Compare: { reference?: ReferenceImage; capture: ComparisonCapture };
};

export type RootScreenName = keyof RootStackParamList;

declare global {
  // React Navigation reads this augmentation to type `useNavigation()`.
  namespace ReactNavigation {
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    interface RootParamList extends RootStackParamList {}
  }
}
