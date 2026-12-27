import { fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Platform } from 'react-native';
import { messages } from '../../i18n';
import { colors } from '../../theme';
import { Alert } from './alert';
import { Button } from './button';
import { Field } from './field';
import { BarBelow, Screen } from './screen';
import { Spinner } from './spinner';
import { Text } from './text';

const mockScheme = jest.fn<'light' | 'dark', []>(() => 'light');
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({ __esModule: true, default: () => mockScheme() }));
const flat = (element: { props: { style?: unknown } }) => Object.assign({}, ...[element.props.style].flat(9));
const style = (name: string) => Object.assign({}, ...[screen.getByLabelText(name).props.style].flat(9));

describe('[MUI-11] the components', () => {
  it('a button has its role and name, is 44 points high and reacts', async () => {
    const onPress = jest.fn();
    await render(<Button title="Save" onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(Object.assign({}, ...[button.props.style].flat(9))).toMatchObject({ minHeight: 44 });
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['disabled', { disabled: true }, { disabled: true, busy: false }],
    ['busy', { busy: true }, { disabled: true, busy: true }],
  ])('a %s button says so and does not react', async (_, props, state) => {
    const onPress = jest.fn();
    await render(<Button title="Save" onPress={onPress} {...props} />);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button.props.accessibilityState).toMatchObject(state);
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('a link button is underlined', async () => {
    await render(<Button title="Other" variant="link" onPress={() => {}} />);
    expect(Object.assign({}, ...[screen.getByText('Other').props.style].flat(9))).toMatchObject({ textDecorationLine: 'underline' });
  });

  it('a field is named by its label and reads its hint', async () => {
    await render(<Field label="Name" hint="Your full name." />);
    expect(screen.getByLabelText('Name').props.accessibilityHint).toBe('Your full name.');
    expect(screen.getByText('Your full name.')).toBeTruthy();
    expect(style('Name')).toMatchObject({ borderColor: colors.light.input, color: colors.light.foreground });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a wrong field shows the error next to it and reads it instead of the hint', async () => {
    await render(<Field label="Name" hint="Your full name." error="Enter a name." />);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a name.');
    expect(screen.getByLabelText('Name').props.accessibilityHint).toBe('Enter a name.');
    expect(screen.queryByText('Your full name.')).toBeNull();
    expect(style('Name')).toMatchObject({ borderColor: colors.light.destructive });
  });

  it('a new error is announced on iOS, which has no live regions', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    Platform.OS = 'ios';
    await render(<Alert message="It failed." />);
    expect(announce).toHaveBeenCalledWith('It failed.');
    expect(screen.getByRole('alert').props.accessibilityLiveRegion).toBe('polite');
    announce.mockClear();
    // Android reads the live region itself: an announcement would say it twice.
    Platform.OS = 'android';
    await render(<Alert message="Again." />);
    expect(announce).not.toHaveBeenCalled();
    Platform.OS = 'ios';
    announce.mockRestore();
  });

  it('a spinner says that something is loading', async () => {
    await render(<Spinner />);
    expect(screen.getByLabelText(messages.common.loading)).toBeTruthy();
  });

  it('a screen and a title take the colors of the theme, and a title is a header', async () => {
    await render(
      <Screen scroll>
        <Text variant="title">Heading</Text>
        <Text variant="muted">Quiet</Text>
      </Screen>,
    );
    expect(screen.getByRole('header', { name: 'Heading' })).toBeTruthy();
    expect(Object.assign({}, ...[screen.getByText('Quiet').props.style].flat(9))).toMatchObject({ color: colors.light.muted });
  });

  it('[MUI-04] the components are drawn in the dark colors on a dark device', async () => {
    mockScheme.mockReturnValue('dark');
    await render(
      <Screen>
        <Text>Words</Text>
        <Field label="Name" />
        <Button title="Save" onPress={() => {}} />
      </Screen>,
    );
    expect(flat(screen.getByTestId('screen'))).toMatchObject({ backgroundColor: colors.dark.background });
    expect(flat(screen.getByText('Words'))).toMatchObject({ color: colors.dark.foreground });
    expect(style('Name')).toMatchObject({ color: colors.dark.foreground, borderColor: colors.dark.input });
    expect(flat(screen.getByRole('button', { name: 'Save' }))).toMatchObject({ backgroundColor: colors.dark.primary });
    mockScheme.mockReturnValue('light');
  });

  it('a screen with a bar below leaves the bottom of the device to the bar', async () => {
    const view = await render(<Screen>{null}</Screen>);
    expect(screen.getByTestId('screen').props.edges).toHaveProperty('bottom', 'additive');
    await view.rerender(
      <BarBelow.Provider value>
        <Screen>{null}</Screen>
      </BarBelow.Provider>,
    );
    expect(screen.getByTestId('screen').props.edges).toHaveProperty('bottom', 'off');
  });
});
