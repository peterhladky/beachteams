/** Self-check of the REQ-125 icon helpers on a tiny fake control (not part of the app; it passes without the feature). */
import { Ionicons } from '@expo/vector-icons';
import { render, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import { BIN_ICONS, PLUS_ICONS, endsWithIcon, hasIconNamed, isIconOnly, visibleWords } from '../../helpers/iconButton';

describe('REQ-125 helpers: icon readers', () => {
  it('reads an icon-only plus button and a row that ends with a plus', async () => {
    await render(
      <>
        <Pressable accessibilityRole="button" accessibilityLabel="Add">
          <Ionicons name="add" size={24} color="#fff" />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Anna">
          <Text>Anna</Text>
          <Ionicons name="add-circle-outline" size={24} color="#fff" />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Remove Anna">
          <Ionicons name="trash-outline" size={24} color="#fff" />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Remove Bob">
          <Text>Remove</Text>
        </Pressable>
      </>,
    );
    const add = screen.getByRole('button', { name: 'Add' });
    expect(isIconOnly(add)).toBe(true);
    expect(hasIconNamed(add, PLUS_ICONS)).toBe(true);
    expect(hasIconNamed(add, BIN_ICONS)).toBe(false);
    const row = screen.getByRole('button', { name: 'Anna' });
    expect(visibleWords(row)).toEqual(['Anna']);
    expect(endsWithIcon(row, PLUS_ICONS)).toBe(true);
    expect(isIconOnly(screen.getByRole('button', { name: 'Remove Anna' }))).toBe(true);
    expect(hasIconNamed(screen.getByRole('button', { name: 'Remove Anna' }), BIN_ICONS)).toBe(true);
    expect(isIconOnly(screen.getByRole('button', { name: 'Remove Bob' }))).toBe(false);
  });
});
