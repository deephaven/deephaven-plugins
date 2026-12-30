import React from 'react';
import { defaultTheme, Provider } from '@adobe/react-spectrum';
import { render, screen } from '@testing-library/react';
import { Checkbox } from './Checkbox';
import { CheckboxGroup } from './CheckboxGroup';

describe('CheckboxGroup', () => {
  it('renders Checkbox children as checkboxes', () => {
    render(
      <Provider theme={defaultTheme}>
        <CheckboxGroup label="Fruit">
          <Checkbox value="apple">Apple</Checkbox>
          <Checkbox value="banana">Banana</Checkbox>
        </CheckboxGroup>
      </Provider>
    );

    expect(screen.getByRole('checkbox', { name: 'Apple' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Banana' })).toBeTruthy();
  });

  it('renders boolean children as checkboxes', () => {
    render(
      <Provider theme={defaultTheme}>
        <CheckboxGroup label="Flags">{[true, false]}</CheckboxGroup>
      </Provider>
    );

    expect(screen.getByRole('checkbox', { name: 'true' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'false' })).toBeTruthy();
  });
});
