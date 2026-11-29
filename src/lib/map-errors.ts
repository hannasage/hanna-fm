/** The map has no data for the month that was asked for. It lives apart from the data source so a swap of the source keeps it. */
export class UnknownMonthError extends Error {
  constructor(month: string) {
    super(`The map has no month "${month.slice(0, 40)}".`);
    this.name = "UnknownMonthError";
  }
}
