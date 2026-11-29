import { Stack } from 'expo-router';

import PlaysScreen from '../components/PlaysScreen';

export default function PlaysRoute() {
  return (
    <>
      <Stack.Screen options={{ title: 'Upcoming plays' }} />
      <PlaysScreen />
    </>
  );
}
