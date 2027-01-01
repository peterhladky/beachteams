import { ActivityIndicator, Switch, View } from 'react-native';
import { render, screen } from '@testing-library/react-native';

import { switchIsNavy } from '../../helpers/switchLook';

// Guards the colour readers used by manageTeamsLook.test.tsx (how the test renderer shows these props).
describe('REQ-139: colour readers', () => {
  it('reads the navy "on" colour of a Switch and the colour of a spinner', async () => {
    await render(
      <View>
        <Switch accessibilityLabel="navy" value trackColor={{ true: '#3A4F8F' }} />
        <Switch accessibilityLabel="plain" value />
        <ActivityIndicator accessibilityLabel="spin" color="#3A4F8F" />
      </View>,
    );
    expect(switchIsNavy(screen.getByLabelText('navy', { hidden: true }))).toBe(true);
    expect(switchIsNavy(screen.getByLabelText('plain', { hidden: true }))).toBe(false);
    expect(screen.getByLabelText('spin', { hidden: true }).props.color).toBe('#3A4F8F');
  });
});
