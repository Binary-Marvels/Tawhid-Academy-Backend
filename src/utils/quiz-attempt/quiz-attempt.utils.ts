const validateRequiredFields = (fields: Record<string, any>) => {
  const missingFields = Object.entries(fields)
    .filter(([_, value]) => !value)
    .map(([key]) => key);

  return missingFields.length ? missingFields : null;
};

export { validateRequiredFields };
