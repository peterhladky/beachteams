import { Pressable } from 'react-native';
import type { BottomTabBarButtonProps } from 'expo-router/build/layouts/Tabs';

/**
 * Tab bar item with an accessibility label exactly equal to the tab name, role "tab"
 * and the selected state (the default item adds a ", tab, n of 4" suffix and role "button").
 */
export function createTabButton(name: string) {
  return function TabButton(props: BottomTabBarButtonProps) {
    const selected = props['aria-selected'] === true || props.accessibilityState?.selected === true;
    return (
      <Pressable
        role="tab"
        accessibilityLabel={name}
        accessibilityState={{ selected }}
        onPress={props.onPress}
        onLongPress={props.onLongPress}
        testID={props.testID}
        style={props.style}
      >
        {props.children}
      </Pressable>
    );
  };
}
