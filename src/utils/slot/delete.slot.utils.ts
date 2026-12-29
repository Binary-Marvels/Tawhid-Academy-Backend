import moment from 'moment-timezone';

const slotDateDstResult = ({
  parentSlotDate,
  slotDate,
  timezone,
}: {
  parentSlotDate: any;
  slotDate: any;
  timezone: string;
}) => {
  const isParentDst = moment.tz(parentSlotDate, timezone).isDST();
  const isEventDateDst = moment.tz(slotDate, timezone).isDST();

  let date: any = null;
  if (isEventDateDst && isParentDst) {
    return (date = slotDate);
  } else if (isParentDst && !isEventDateDst) {
    const dateWithAddedHour = moment(slotDate)
      .tz(timezone)
      .subtract(1, 'hour')
      .toDate();

    return (date = dateWithAddedHour);
  } else if (!isParentDst && !isEventDateDst) {
    return (date = slotDate);
  } else if (!isParentDst && isEventDateDst) {
    const dateWithAddedHour = moment(slotDate)
      .tz(timezone)
      .add(1, 'hour')
      .toDate();
    return (date = dateWithAddedHour);
  }
  return date;
};

const slotDateDstReverseResult = ({
  parentSlotDate,
  slotDate,
  timezone,
}: {
  parentSlotDate: any;
  slotDate: any;
  timezone: string;
}) => {
  const isParentDst = moment.tz(parentSlotDate, timezone).isDST();
  const isEventDateDst = moment.tz(slotDate, timezone).isDST();

  let date: any = null;
  if (isParentDst === true && isEventDateDst === false) {
    const dateWithSubtrectHour = moment(slotDate)
      .tz(timezone)
      .add(1, 'hour')
      .toDate();
    date = dateWithSubtrectHour;
  } else if (isParentDst === false && isEventDateDst === true) {
    const dateWithAddedHour = moment(slotDate)
      .tz(timezone)
      .subtract(1, 'hour')
      .toDate();
    date = dateWithAddedHour;
  } else {
    date = slotDate;
  }
  return date;
};

export { slotDateDstResult, slotDateDstReverseResult };
