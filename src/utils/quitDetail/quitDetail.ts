import moment from 'moment-timezone';

function GreatestRRuleEnd(slots: any) {
  return slots.reduce((max: any, slot: any) => {
    return moment(slot.rRuleEnd).isAfter(moment(max.rRuleEnd)) ? slot : max;
  });
}

export { GreatestRRuleEnd };
