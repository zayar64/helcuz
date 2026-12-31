export const MONTH_NAMES = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December"
];

export const formatDate = (
    date: number | Date | string,
    fullMonthName: boolean = true
): string => {
    try {
        // "YYYY-MM-DD" is a calendar day, not a UTC instant: parse it as local.
        const plain =
            typeof date === "string"
                ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
                : null;
        const parsedDate = plain
            ? new Date(Number(plain[1]), Number(plain[2]) - 1, Number(plain[3]))
            : new Date(date);
        if (isNaN(parsedDate.getTime())) throw new TypeError("Invalid Date!");

        return `${
            fullMonthName
                ? MONTH_NAMES[parsedDate.getMonth()]
                : MONTH_NAMES[parsedDate.getMonth()].slice(0, 3)
        } ${parsedDate.getDate()}, ${parsedDate.getFullYear()}`;
    } catch {
        return String(date);
    }
};