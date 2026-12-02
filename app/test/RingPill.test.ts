import { mount } from '@vue/test-utils'
import { describe, expect, test } from 'vitest'
import RingPill from '../src/components/RingPill.vue'

describe('RingPill.vue', () => {
  test('shows the ring name in the ring color', () => {
    const wrapper = mount(RingPill, { props: { ring: 'HOLD' } })
    expect(wrapper.text()).toBe('HOLD')
    expect(wrapper.attributes('style')).toContain('color: rgb(240, 171, 0)')
  })
})
