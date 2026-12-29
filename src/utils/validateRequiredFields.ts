const validateRequiredFields = (
  body: Record<string, any>,
  requiredFields: string[]
): string[] => {
  const missingFields: string[] = [];

  for (const field of requiredFields) {
    if (
      body[field] === undefined ||
      body[field] === null ||
      body[field] === '' ||
      (Array.isArray(body[field]) && body[field].length === 0)
    ) {
      missingFields.push(field);
    }
  }

  return missingFields;
};

export { validateRequiredFields };
