/**
 * Help for every built-in function: signature, one-line description (English + Persian) and the meaning of each parameter.
 * Custom functions (macros) bring their own FnDoc (see FunctionsDialog).
 */
export interface FnParamDoc {
  name: string;
  optional?: boolean;
  variadic?: boolean;
  en?: string;
  fa?: string;
}
export interface FnDoc {
  sig: string;
  en: string;
  fa: string;
  params: FnParamDoc[];
}

/** Meaning of the usual parameter names (used when a function does not describe its own). */
export const PARAM_HELP: Record<string, [string, string]> = {
  difficulty: ['1/easy, 2/medium, 3/hard or 4/expert', '۱/easy، ۲/medium، ۳/hard یا ۴/expert'],
  seed: ['A whole number: the same seed always gives the same puzzle (leave out for a random one)', 'یک عدد صحیح: seed یکسان همیشه جدول یکسان می‌دهد (برای جدول تصادفی خالی بگذارید)'],
  grid: ['A 9×9 range (blank or 0 = empty cell)', 'یک محدودهٔ ۹×۹ (خالی یا ۰ = خانهٔ خالی)'],
  matrix: ['Decision matrix: a row per alternative, a column per criterion (numbers only, no headers)', 'ماتریس تصمیم: هر گزینه یک ردیف، هر معیار یک ستون (فقط عدد، بدون عنوان)'],
  weights: ['Criteria weights, one per column (they are normalised to sum 1; omitted = equal)', 'وزن معیارها، یکی برای هر ستون (به مجموع ۱ نرمال می‌شوند؛ اگر نباشد برابر)'],
  types: ['"benefit" (more is better) or "cost" (less is better) per column, or one value for all', '«benefit» (بیشتر بهتر) یا «cost» (کمتر بهتر) برای هر ستون، یا یک مقدار برای همه'],
  method: ['"saw", "waspas", "topsis", "vikor", "promethee" or "electre"', 'یکی از saw، waspas، topsis، vikor، promethee یا electre'],
  number: ['A number, a cell or a range of numbers', 'یک عدد، سلول یا محدوده‌ای از اعداد'],
  value: ['The value or cell to use', 'مقدار یا سلولی که باید استفاده شود'],
  text: ['Text or a cell that holds text', 'متن یا سلولی که متن دارد'],
  range: ['The cells to look at, e.g. A1:A10', 'سلول‌های مورد نظر، مثلاً A1:A10'],
  array: ['A range or list of values', 'یک محدوده یا فهرست از مقادیر'],
  criteria: ['The condition, e.g. ">5", "apple" or a cell', 'شرط، مثلاً ">5" یا "apple" یا یک سلول'],
  sum_range: ['The cells to add up (defaults to range)', 'سلول‌هایی که جمع می‌شوند (پیش‌فرض همان range)'],
  test: ['A condition that is TRUE or FALSE', 'شرطی که درست یا نادرست است'],
  if_true: ['Result when the condition is TRUE', 'نتیجه وقتی شرط درست است'],
  if_false: ['Result when the condition is FALSE', 'نتیجه وقتی شرط نادرست است'],
  digits: ['Number of decimal places', 'تعداد رقم اعشار'],
  n: ['How many', 'چند تا'],
  start: ['Position to start at (first = 1)', 'جایگاه شروع (اولی = ۱)'],
  delimiter: ['Text placed between the items', 'متنی که بین موارد قرار می‌گیرد'],
  lookup_value: ['The value to look for', 'مقداری که جست‌وجو می‌شود'],
  table: ['The table (range) to search; the first column is searched', 'جدول (محدوده)؛ ستون اول جست‌وجو می‌شود'],
  col_index: ['Which column of the table to return (first = 1)', 'کدام ستون جدول برگردانده شود (اولی = ۱)'],
  exact: ['FALSE = exact match; TRUE/omitted = nearest smaller', 'FALSE = تطابق دقیق؛ TRUE یا خالی = نزدیک‌ترین کوچک‌تر'],
  year: ['Year, e.g. 2026', 'سال، مثلاً 2026'],
  month: ['Month 1–12', 'ماه ۱ تا ۱۲'],
  day: ['Day of the month', 'روز ماه'],
  date: ['A date or a cell with a date', 'یک تاریخ یا سلولی که تاریخ دارد'],
  rate: ['Interest rate per period', 'نرخ بهره در هر دوره'],
  nper: ['Number of periods', 'تعداد دوره‌ها'],
  pmt: ['Payment per period', 'پرداخت در هر دوره'],
  pv: ['Present value', 'ارزش فعلی'],
  fv: ['Future value', 'ارزش آینده'],
  type: ['0 = payment at end of period, 1 = at start', '۰ = پایان دوره، ۱ = ابتدای دوره'],
  known_y: ['The known y values', 'مقادیر شناخته‌شده‌ی y'],
  known_x: ['The known x values', 'مقادیر شناخته‌شده‌ی x'],
  x: ['The x value', 'مقدار x'],
  k: ['Position counted from the largest/smallest', 'رتبه از بزرگ‌ترین/کوچک‌ترین'],
};

// name | signature (params in order; [x] optional; … repeats) | English | Persian
const RAW = `
SUM|number1, [number2], …|Adds all the numbers.|جمع همه‌ی اعداد.
PRODUCT|number1, [number2], …|Multiplies all the numbers.|حاصل‌ضرب همه‌ی اعداد.
AVERAGE|number1, [number2], …|Average (arithmetic mean) of the numbers.|میانگین اعداد.
MIN|number1, [number2], …|Smallest number.|کوچک‌ترین عدد.
MAX|number1, [number2], …|Largest number.|بزرگ‌ترین عدد.
COUNT|value1, [value2], …|Counts the cells that hold numbers.|تعداد سلول‌هایی که عدد دارند.
COUNTA|value1, [value2], …|Counts the cells that are not empty.|تعداد سلول‌های غیرخالی.
COUNTBLANK|range|Counts empty cells in a range.|تعداد سلول‌های خالی یک محدوده.
ABS|number|Absolute value (drops the minus sign).|قدر مطلق عدد.
SIGN|number|1 for positive, -1 for negative, 0 for zero.|علامت عدد: ۱، ‎-۱ یا ۰.
ROUND|number, digits|Rounds to a number of decimals.|گرد کردن به تعداد اعشار مشخص.
ROUNDUP|number, digits|Rounds away from zero.|گرد کردن به بالا (دور از صفر).
ROUNDDOWN|number, digits|Rounds toward zero.|گرد کردن به پایین (به سمت صفر).
TRUNC|number, [digits]|Cuts off the decimals.|حذف اعشار بدون گرد کردن.
INT|number|Rounds down to the nearest integer.|گرد کردن به نزدیک‌ترین عدد صحیح کوچک‌تر.
CEILING|number, [significance]|Rounds up to a multiple.|گرد کردن به بالا تا مضرب مشخص.
FLOOR|number, [significance]|Rounds down to a multiple.|گرد کردن به پایین تا مضرب مشخص.
MROUND|number, multiple|Rounds to the nearest multiple.|گرد کردن به نزدیک‌ترین مضرب.
MOD|number, divisor|Remainder after division.|باقیمانده‌ی تقسیم.
QUOTIENT|numerator, denominator|Integer part of a division.|خارج‌قسمت صحیح تقسیم.
POWER|number, power|Number raised to a power.|توان یک عدد.
SQRT|number|Square root.|ریشه‌ی دوم.
EXP|number|e raised to the number.|e به توان عدد.
LN|number|Natural logarithm.|لگاریتم طبیعی.
LOG|number, [base]|Logarithm to a base (default 10).|لگاریتم در مبنای دلخواه (پیش‌فرض ۱۰).
LOG10|number|Base-10 logarithm.|لگاریتم در مبنای ۱۰.
PI||The number π (3.14159…).|عدد π.
RAND||A random number between 0 and 1.|عدد تصادفی بین ۰ و ۱.
RANDBETWEEN|bottom, top|A random whole number between two numbers.|عدد صحیح تصادفی بین دو عدد.
FACT|number|Factorial (n!).|فاکتوریل.
GCD|number1, [number2], …|Greatest common divisor.|بزرگ‌ترین مقسوم‌علیه مشترک.
LCM|number1, [number2], …|Least common multiple.|کوچک‌ترین مضرب مشترک.
EVEN|number|Rounds up to the nearest even integer.|گرد کردن به نزدیک‌ترین زوج بزرگ‌تر.
ODD|number|Rounds up to the nearest odd integer.|گرد کردن به نزدیک‌ترین فرد بزرگ‌تر.
SIN|number|Sine (angle in radians).|سینوس (زاویه به رادیان).
COS|number|Cosine (angle in radians).|کسینوس (زاویه به رادیان).
TAN|number|Tangent (angle in radians).|تانژانت (زاویه به رادیان).
ASIN|number|Arcsine.|آرک‌سینوس.
ACOS|number|Arccosine.|آرک‌کسینوس.
ATAN|number|Arctangent.|آرک‌تانژانت.
ATAN2|x, y|Arctangent from x and y coordinates.|آرک‌تانژانت از مختصات x و y.
DEGREES|number|Radians to degrees.|تبدیل رادیان به درجه.
RADIANS|number|Degrees to radians.|تبدیل درجه به رادیان.
SUMSQ|number1, [number2], …|Sum of the squares.|مجموع مربعات.
SUMPRODUCT|array1, [array2], …|Multiplies ranges item by item and adds the results.|ضرب درایه‌به‌درایه‌ی محدوده‌ها و جمع نتایج.
MEDIAN|number1, [number2], …|Middle value.|میانه (مقدار وسط).
MODE|number1, [number2], …|Most frequent value.|مد (پرتکرارترین مقدار).
STDEV|number1, [number2], …|Standard deviation of a sample.|انحراف معیار نمونه.
STDEVP|number1, [number2], …|Standard deviation of a whole population.|انحراف معیار جامعه.
VAR|number1, [number2], …|Variance of a sample.|واریانس نمونه.
VARP|number1, [number2], …|Variance of a whole population.|واریانس جامعه.
LARGE|array, k|The k-th largest value.|k‌امین مقدار بزرگ.
SMALL|array, k|The k-th smallest value.|k‌امین مقدار کوچک.
RANK|number, ref, [order]|Rank of a number in a list (0/omitted = largest is 1).|رتبه‌ی عدد در فهرست (۰ یا خالی = بزرگ‌ترین رتبه ۱).
PERCENTILE|array, k|The k-th percentile (k between 0 and 1).|صدک k‌ام (k بین ۰ و ۱).
QUARTILE|array, quart|Quartile 0–4.|چارک ۰ تا ۴.
CORREL|array1, array2|Correlation of two series.|ضریب همبستگی دو سری.
SLOPE|known_y, known_x|Slope of the regression line.|شیب خط رگرسیون.
INTERCEPT|known_y, known_x|Where the regression line crosses the y axis.|عرض از مبدأ خط رگرسیون.
FORECAST|x, known_y, known_x|Predicts a y value along the trend line.|پیش‌بینی y روی خط روند.
RSQ|known_y, known_x|R-squared of the regression.|ضریب تعیین (R²).
COUNTIF|range, criteria|Counts the cells that meet a condition.|تعداد سلول‌هایی که شرط را دارند.
COUNTIFS|range1, criteria1, [range2], [criteria2], …|Counts rows that meet all the conditions.|تعداد ردیف‌هایی که همه‌ی شرط‌ها را دارند.
SUMIF|range, criteria, [sum_range]|Adds the cells that meet a condition.|جمع سلول‌هایی که شرط را دارند.
SUMIFS|sum_range, range1, criteria1, [range2], [criteria2], …|Adds the cells that meet all the conditions.|جمع سلول‌هایی که همه‌ی شرط‌ها را دارند.
AVERAGEIF|range, criteria, [average_range]|Average of the cells that meet a condition.|میانگین سلول‌هایی که شرط را دارند.
AVERAGEIFS|average_range, range1, criteria1, [range2], [criteria2], …|Average of the cells that meet all the conditions.|میانگین سلول‌هایی که همه‌ی شرط‌ها را دارند.
MAXIFS|max_range, range1, criteria1, [range2], [criteria2], …|Largest value among the cells that meet the conditions.|بیشینه‌ی سلول‌هایی که شرط‌ها را دارند.
MINIFS|min_range, range1, criteria1, [range2], [criteria2], …|Smallest value among the cells that meet the conditions.|کمینه‌ی سلول‌هایی که شرط‌ها را دارند.
IF|test, if_true, [if_false]|Returns one value if the test is TRUE, another if FALSE.|اگر شرط درست بود یک مقدار، وگرنه مقدار دیگر.
IFS|test1, value1, [test2], [value2], …|Checks several conditions and returns the first match.|چند شرط را بررسی و اولین شرط درست را برمی‌گرداند.
IFERROR|value, if_error|Returns a fallback when the value is an error.|اگر مقدار خطا بود، مقدار جایگزین.
IFNA|value, if_na|Returns a fallback only for #N/A.|فقط برای خطای #N/A مقدار جایگزین.
CHOOSE|index, value1, [value2], …|Picks the n-th value from a list.|مقدار n‌ام را از فهرست انتخاب می‌کند.
SWITCH|expression, value1, result1, [value2], [result2], …|Compares a value with cases and returns the matching result.|مقدار را با حالت‌ها مقایسه و نتیجه‌ی مطابق را برمی‌گرداند.
AND|logical1, [logical2], …|TRUE when all conditions are TRUE.|درست اگر همه‌ی شرط‌ها درست باشند.
OR|logical1, [logical2], …|TRUE when any condition is TRUE.|درست اگر یکی از شرط‌ها درست باشد.
XOR|logical1, [logical2], …|TRUE when an odd number of conditions are TRUE.|درست اگر تعداد فردی از شرط‌ها درست باشد.
NOT|logical|Reverses TRUE and FALSE.|درست را نادرست و برعکس می‌کند.
TRUE||The value TRUE.|مقدار درست.
FALSE||The value FALSE.|مقدار نادرست.
ISBLANK|value|TRUE if the cell is empty.|درست اگر سلول خالی باشد.
ISNUMBER|value|TRUE if the value is a number.|درست اگر مقدار عدد باشد.
ISTEXT|value|TRUE if the value is text.|درست اگر مقدار متن باشد.
ISLOGICAL|value|TRUE if the value is TRUE/FALSE.|درست اگر مقدار منطقی باشد.
ISERROR|value|TRUE if the value is any error.|درست اگر مقدار هر خطایی باشد.
ISERR|value|TRUE if the value is an error other than #N/A.|درست اگر خطا باشد (به‌جز #N/A).
ISNA|value|TRUE if the value is #N/A.|درست اگر مقدار #N/A باشد.
ISEVEN|number|TRUE if the number is even.|درست اگر عدد زوج باشد.
ISODD|number|TRUE if the number is odd.|درست اگر عدد فرد باشد.
NA||Returns the error #N/A.|خطای #N/A را برمی‌گرداند.
LEN|text|Number of characters.|تعداد نویسه‌ها.
LEFT|text, [n]|The first n characters.|n نویسه‌ی اول.
RIGHT|text, [n]|The last n characters.|n نویسه‌ی آخر.
MID|text, start, n|n characters from a position.|n نویسه از یک جایگاه.
HYPERLINK|url, [text]|Shows a clickable link (Ctrl+click opens it); returns the text, or the address when no text is given.|پیوند قابل کلیک نشان می‌دهد (با Ctrl+کلیک باز می‌شود)؛ متن را برمی‌گرداند، یا آدرس اگر متنی نباشد.
SUBTOTAL|function_num, ref1, [ref2], …|Totals a range with a chosen function: 1 AVERAGE, 2 COUNT, 3 COUNTA, 4 MAX, 5 MIN, 6 PRODUCT, 7 STDEV, 8 STDEVP, 9 SUM, 10 VAR, 11 VARP (add 100 to ignore hidden rows in Excel).|جمع‌بندی یک محدوده با تابعی که انتخاب می‌کنید: ۱ میانگین، ۲ تعداد عددها، ۳ تعداد پُرها، ۴ بیشترین، ۵ کمترین، ۶ ضرب، ۷ انحراف معیار، ۹ جمع و … (در اکسل با افزودن ۱۰۰ ردیف‌های پنهان نادیده گرفته می‌شوند).
UPPER|text|Converts to UPPER CASE.|تبدیل به حروف بزرگ.
LOWER|text|Converts to lower case.|تبدیل به حروف کوچک.
PROPER|text|Capitalises Each Word.|حرف اول هر کلمه بزرگ.
TRIM|text|Removes extra spaces.|حذف فاصله‌های اضافی.
CLEAN|text|Removes non-printing characters.|حذف نویسه‌های غیرقابل چاپ.
CONCAT|text1, [text2], …|Joins texts together.|چسباندن متن‌ها به هم.
CONCATENATE|text1, [text2], …|Joins texts together (older name of CONCAT).|چسباندن متن‌ها (نام قدیمی CONCAT).
TEXTJOIN|delimiter, ignore_empty, text1, [text2], …|Joins texts with a separator between them.|چسباندن متن‌ها با جداکننده.
SUBSTITUTE|text, old_text, new_text, [instance]|Replaces text inside text by content.|جایگزینی متن قدیمی با جدید.
REPLACE|text, start, n, new_text|Replaces n characters from a position.|جایگزینی n نویسه از یک جایگاه.
FIND|find_text, within_text, [start]|Position of a text (case-sensitive).|جایگاه یک متن (حساس به حروف).
SEARCH|find_text, within_text, [start]|Position of a text (ignores case, allows * and ?).|جایگاه یک متن (بدون حساسیت به حروف).
REPT|text, times|Repeats a text.|تکرار متن.
EXACT|text1, text2|TRUE if both texts are identical.|درست اگر دو متن دقیقاً یکسان باشند.
CHAR|number|Character for a code.|نویسه‌ی مربوط به یک کد.
CODE|text|Code of the first character.|کد نویسه‌ی اول.
T|value|Returns the value only if it is text.|فقط اگر مقدار متن باشد آن را برمی‌گرداند.
N|value|Converts a value to a number.|تبدیل مقدار به عدد.
VALUE|text|Converts text that looks like a number to a number.|تبدیل متنِ شبیه عدد به عدد.
TEXT|value, format|Formats a number or date as text, e.g. "0.00" or "yyyy-mm-dd".|قالب‌بندی عدد یا تاریخ به‌صورت متن، مثلاً "0.00" یا "yyyy-mm-dd".
FIXED|number, [decimals], [no_commas]|Number as text with fixed decimals.|عدد به‌صورت متن با اعشار ثابت.
TODAY||Today's date.|تاریخ امروز.
NOW||Current date and time.|تاریخ و ساعت اکنون.
DATE|year, month, day|Builds a date from year, month and day.|ساخت تاریخ از سال، ماه و روز.
TIME|hour, minute, second|Builds a time of day.|ساخت زمان از ساعت، دقیقه و ثانیه.
YEAR|date|Year of a date.|سال یک تاریخ.
MONTH|date|Month (1–12) of a date.|ماه (۱ تا ۱۲) یک تاریخ.
DAY|date|Day of the month.|روز ماه.
HOUR|time|Hour of a time.|ساعت یک زمان.
MINUTE|time|Minute of a time.|دقیقه‌ی یک زمان.
SECOND|time|Second of a time.|ثانیه‌ی یک زمان.
WEEKDAY|date, [type]|Day of the week as a number.|روز هفته به‌صورت عدد.
DATEVALUE|text|Converts date text to a date.|تبدیل متن تاریخ به تاریخ.
DAYS|end_date, start_date|Days between two dates.|تعداد روزهای بین دو تاریخ.
EDATE|start_date, months|A date some months before/after.|تاریخی چند ماه قبل یا بعد.
EOMONTH|start_date, months|Last day of the month, some months away.|آخرین روز ماه، چند ماه قبل یا بعد.
DATEDIF|start_date, end_date, unit|Difference in "Y", "M" or "D".|اختلاف دو تاریخ به سال ("Y")، ماه ("M") یا روز ("D").
JYEAR|date|Jalali (Persian) year of a date.|سال شمسی یک تاریخ.
JMONTH|date|Jalali month of a date.|ماه شمسی یک تاریخ.
JDAY|date|Jalali day of a date.|روز شمسی یک تاریخ.
JDATE|jalali_year, month, day|Builds a date from a Jalali year, month and day.|ساخت تاریخ از سال، ماه و روز شمسی.
JTEXT|date|A date as Jalali text (1405/01/31).|تاریخ به‌صورت متن شمسی (۱۴۰۵/۰۱/۳۱).
VLOOKUP|lookup_value, table, col_index, [exact]|Finds a value in the first column and returns a value from the same row.|مقدار را در ستون اول جدول پیدا و از همان ردیف مقدار برمی‌گرداند.
HLOOKUP|lookup_value, table, row_index, [exact]|Like VLOOKUP but searches the first row.|مثل VLOOKUP ولی در ردیف اول جست‌وجو می‌کند.
XLOOKUP|lookup_value, lookup_range, return_range, [if_not_found], [match_mode], [search_mode]|Finds a value and returns the matching item from another range.|مقدار را پیدا و مورد مطابق را از محدوده‌ی دیگر برمی‌گرداند.
MATCH|lookup_value, lookup_range, [match_type]|Position of a value in a range.|جایگاه یک مقدار در محدوده.
INDEX|range, row, [col]|The value at a row/column of a range.|مقدار در ردیف/ستون مشخص از یک محدوده.
LOOKUP|lookup_value, lookup_range, [result_range]|Looks a value up in a sorted range.|جست‌وجو در محدوده‌ی مرتب‌شده.
ROWS|range|Number of rows.|تعداد ردیف‌ها.
COLUMNS|range|Number of columns.|تعداد ستون‌ها.
ROW|[ref]|Row number of a cell.|شماره‌ی ردیف یک سلول.
COLUMN|[ref]|Column number of a cell.|شماره‌ی ستون یک سلول.
SEQUENCE|rows, [columns], [start], [step]|A list/grid of consecutive numbers.|فهرست یا جدولی از اعداد پشت‌سرهم.
UNIQUE|array|The distinct values of a range.|مقادیر غیرتکراری یک محدوده.
FILTER|array, include, [if_empty]|Keeps only the rows that meet a condition.|فقط ردیف‌هایی را نگه می‌دارد که شرط را دارند.
SORT|array, [sort_index], [order], [by_col]|Sorts a range.|مرتب‌سازی یک محدوده.
SORTBY|array, by_array, [order]|Sorts a range by another range.|مرتب‌سازی محدوده بر اساس محدوده‌ی دیگر.
SPARKLINE|data, [type], [color]|A tiny chart inside a cell.|نمودار کوچک داخل سلول.
TRANSPOSE|array|Swaps rows and columns.|جابه‌جایی سطر و ستون.
INDIRECT|ref_text, [a1]|A reference built from text.|مرجعی که از روی متن ساخته می‌شود.
ADDRESS|row, column, [abs], [a1]|The text of a cell address.|متن آدرس یک سلول.
MCDM|method, matrix, [weights], [types]|Score of each alternative (row) by a multi-criteria method: "saw", "waspas", "topsis", "vikor" (lower is better), "promethee", "electre", "moora", "copras", "edas", "mabac", "codas" or "aras".|امتیاز هر گزینه (ردیف) با یک روش تصمیم‌گیری چندمعیاره: saw، waspas، topsis، vikor (کمتر بهتر)، promethee، electre، moora، copras، edas، mabac، codas یا aras.
EMV|values, probabilities|Expected value: the sum of value × probability (probabilities are scaled to add up to 1).|امید ریاضی: مجموع مقدار × احتمال (احتمال‌ها به مجموع ۱ مقیاس می‌شوند).
CERTAINTY_EQ|values, probabilities, risk_tolerance, [goal]|Certainty equivalent of a gamble for a cautious decision maker (exponential utility; risk tolerance R in the same unit as the values; goal max or min).|معادل قطعی یک شرط‌بندی برای تصمیم‌گیر محتاط (مطلوبیت نمایی؛ تحمل ریسک R هم‌واحد با مقدارها؛ هدف max یا min).
EVPI|payoffs, probabilities, [goal]|Value of perfect information: actions in rows, states in columns, one probability per state.|ارزش اطلاعات کامل: گزینه‌ها در سطر، حالت‌ها در ستون و یک احتمال برای هر حالت.
TREE_EMV|tree_name|Expected value (or certainty equivalent) of the root of a saved decision tree.|امید ریاضی (یا معادل قطعی) ریشهٔ یک درخت تصمیم ذخیره‌شده.
TREE_BEST|tree_name|Best first choice of a saved decision tree (several if tied).|بهترین انتخاب اول یک درخت تصمیم ذخیره‌شده (در برابری چند تا).
TREE_EVPI|tree_name|Value of perfect information of a saved decision tree.|ارزش اطلاعات کامل یک درخت تصمیم ذخیره‌شده.
TREE_STAT|tree_name, statistic|Risk profile of the best policy: mean, sd, min, max, worst, best or loss (chance of a bad result).|نیمرخ ریسک بهترین راهبرد: mean، sd، min، max، worst، best یا loss (احتمال نتیجهٔ بد).
TREE_NODE|tree_name, node_name|Rolled-back value of a node of a saved decision tree, by the node's name.|مقدار برگشتی یک گره از درخت تصمیم ذخیره‌شده با نام گره.
MEREC_W|matrix, [types]|Criteria weights from the data by MEREC (effect of removing each criterion).|وزن معیارها از داده با روش MEREC (اثر حذف هر معیار).
ROC_W|ranks, [kind]|Criteria weights from ranks (1 = most important): kind "roc" (default), "rs" rank sum or "rr" rank reciprocal.|وزن معیارها از رتبه‌ها (۱ = مهم‌ترین): نوع roc (پیش‌فرض)، rs مجموع رتبه یا rr معکوس رتبه.
SWARA_W|s_values|Criteria weights by SWARA; list the comparative importance of the criteria from most to least important (the first is ignored).|وزن معیارها با SWARA؛ اهمیت نسبی معیارها را از مهم‌ترین به کم‌اهمیت‌ترین بنویسید (اولی نادیده گرفته می‌شود).
DEMATEL_W|influence_matrix|Criteria weights by DEMATEL from the direct-influence matrix (0–4).|وزن معیارها با DEMATEL از ماتریس اثر مستقیم (۰ تا ۴).
MCDM_RANK|method, matrix, [weights], [types]|Rank (1 = best) of each alternative by a multi-criteria method.|رتبهٔ هر گزینه (۱ = بهترین) با یک روش تصمیم‌گیری چندمعیاره.
ENTROPY_W|matrix|Criteria weights (one per column) from Shannon entropy of the data.|وزن معیارها (برای هر ستون) از روی آنتروپی شانون داده‌ها.
CRITIC_W|matrix, [types]|Criteria weights (one per column) by CRITIC: contrast × conflict between criteria.|وزن معیارها (برای هر ستون) به روش CRITIC: تباین × تعارض بین معیارها.
AHP_W|pairwise_matrix|Priorities from an AHP pairwise-comparison matrix (principal eigenvector).|اولویت‌ها از ماتریس مقایسهٔ زوجی AHP (بردار ویژهٔ اصلی).
AHP_CR|pairwise_matrix|Saaty consistency ratio of an AHP matrix (below 0.1 is acceptable).|نرخ ناسازگاری ساعتی ماتریس AHP (کمتر از ۰٫۱ قابل قبول است).
BWM_W|best_to_others, others_to_worst|Criteria weights by the Best-Worst Method from two rows/columns of 1–9 comparisons.|وزن معیارها به روش بهترین–بدترین (BWM) از دو سطر/ستون مقایسهٔ ۱ تا ۹.
PMT|rate, nper, pv, [fv], [type]|Loan payment per period.|مبلغ قسط وام در هر دوره.
FV|rate, nper, pmt, [pv], [type]|Future value of an investment.|ارزش آینده‌ی یک سرمایه‌گذاری.
PV|rate, nper, pmt, [fv], [type]|Present value of an investment.|ارزش فعلی یک سرمایه‌گذاری.
NPV|rate, value1, [value2], …|Net present value of cash flows.|ارزش خالص فعلی جریان‌های نقدی.
IRR|values, [guess]|Internal rate of return.|نرخ بازده داخلی.
XNPV|rate, values, dates|Net present value for cash flows on irregular dates.|ارزش خالص فعلی جریان‌های نقدی با تاریخ‌های نامنظم.
XIRR|values, dates, [guess]|Internal rate of return for cash flows on irregular dates.|نرخ بازده داخلی برای جریان‌های نقدی با تاریخ‌های نامنظم.
MIRR|values, finance_rate, reinvest_rate|Modified internal rate of return.|نرخ بازده داخلی اصلاح‌شده.
IPMT|rate, per, nper, pv, [fv], [type]|Interest part of a loan payment.|سهم سود از یک قسط وام.
PPMT|rate, per, nper, pv, [fv], [type]|Principal part of a loan payment.|سهم اصل از یک قسط وام.
NPER|rate, pmt, pv, [fv], [type]|Number of periods of an investment or loan.|تعداد دوره‌های یک سرمایه‌گذاری یا وام.
RATE|nper, pmt, pv, [fv], [type], [guess]|Interest rate per period.|نرخ سود در هر دوره.
SLN|cost, salvage, life|Straight-line depreciation per period.|استهلاک خط مستقیم در هر دوره.
SYD|cost, salvage, life, per|Sum-of-years'-digits depreciation.|استهلاک مجموع ارقام سنوات.
DDB|cost, salvage, life, period, [factor]|Double-declining-balance depreciation.|استهلاک مانده نزولی مضاعف.
DB|cost, salvage, life, period, [month]|Fixed-declining-balance depreciation.|استهلاک مانده نزولی ثابت.
EFFECT|nominal_rate, npery|Effective annual interest rate.|نرخ سود مؤثر سالانه.
NOMINAL|effect_rate, npery|Nominal annual interest rate.|نرخ سود اسمی سالانه.
NETWORKDAYS|start, end, [holidays]|Working days between two dates (Mon–Fri).|تعداد روزهای کاری بین دو تاریخ (دوشنبه تا جمعه).
NETWORKDAYS.INTL|start, end, [weekend], [holidays]|Working days with a custom weekend.|روزهای کاری با تعطیلی آخر هفتهٔ دلخواه.
WORKDAY|start, days, [holidays]|Date after a number of working days.|تاریخ پس از چند روز کاری.
WORKDAY.INTL|start, days, [weekend], [holidays]|Date after working days with a custom weekend.|تاریخ پس از چند روز کاری با آخر هفتهٔ دلخواه.
ISOWEEKNUM|date|ISO week number of a date.|شمارهٔ هفتهٔ ISO یک تاریخ.
WEEKNUM|date, [type]|Week number of the year.|شمارهٔ هفته در سال.
YEARFRAC|start, end, [basis]|Fraction of a year between two dates.|کسری از سال بین دو تاریخ.
PERCENTILE.INC|array, k|Inclusive k-th percentile.|صدک k‌ام (شامل).
PERCENTILE.EXC|array, k|Exclusive k-th percentile.|صدک k‌ام (غیرشامل).
QUARTILE.INC|array, quart|Inclusive quartile.|چارک (شامل).
QUARTILE.EXC|array, quart|Exclusive quartile.|چارک (غیرشامل).
RANK.EQ|number, ref, [order]|Rank of a number; ties share the top rank.|رتبهٔ یک عدد؛ مساوی‌ها رتبهٔ بالاتر را می‌گیرند.
COVARIANCE.S|array1, array2|Sample covariance.|کوواریانس نمونه.
COVARIANCE.P|array1, array2|Population covariance.|کوواریانس جامعه.
STEYX|known_y, known_x|Standard error of the regression estimate.|خطای استاندارد برآورد رگرسیون.
NORM.DIST|x, mean, sd, cumulative|Normal distribution.|توزیع نرمال.
NORM.S.DIST|z, cumulative|Standard normal distribution.|توزیع نرمال استاندارد.
NORM.INV|p, mean, sd|Inverse of the normal distribution.|معکوس توزیع نرمال.
NORM.S.INV|p|Inverse of the standard normal distribution.|معکوس توزیع نرمال استاندارد.
CONFIDENCE.NORM|alpha, sd, n|Confidence interval half-width for a mean.|نیم‌پهنای بازهٔ اطمینان میانگین.
T.DIST|x, df, cumulative|Student t distribution (left tail).|توزیع t استیودنت (دم چپ).
T.DIST.RT|x, df|Student t distribution (right tail).|توزیع t استیودنت (دم راست).
T.DIST.2T|x, df|Student t distribution (two tails).|توزیع t استیودنت (دو دم).
T.INV|p, df|Inverse of the t distribution.|معکوس توزیع t.
T.INV.2T|p, df|Two-tailed inverse of the t distribution.|معکوس دو دمی توزیع t.
T.TEST|array1, array2, tails, type|p-value of a t-test (1 paired, 2 equal variance, 3 Welch).|مقدار p آزمون t (۱ زوجی، ۲ واریانس برابر، ۳ ولچ).
FREQUENCY|data, bins|Frequency distribution as a vertical array.|توزیع فراوانی به‌صورت آرایهٔ عمودی.
LINEST|known_y, [known_x], [const], [stats]|Linear regression coefficients (and statistics).|ضرایب رگرسیون خطی (و آماره‌ها).
TREND|known_y, [known_x], [new_x], [const]|Values along a linear trend.|مقادیر روی خط روند.
GROWTH|known_y, [known_x], [new_x], [const]|Values along an exponential trend.|مقادیر روی روند نمایی.
MMULT|array1, array2|Matrix product.|حاصل‌ضرب ماتریسی.
MDETERMINANT|matrix|Determinant of a square matrix.|دترمینان ماتریس مربعی.
COUPPCD|settle, maturity, freq, [basis]|Previous coupon date.|تاریخ کوپن قبلی.
COUPNCD|settle, maturity, freq, [basis]|Next coupon date.|تاریخ کوپن بعدی.
COUPNUM|settle, maturity, freq, [basis]|Number of coupons left.|تعداد کوپن‌های باقی‌مانده.
COUPDAYS|settle, maturity, freq, [basis]|Days in the current coupon period.|روزهای دورهٔ کوپن جاری.
COUPDAYBS|settle, maturity, freq, [basis]|Days from period start to settlement.|روز از آغاز دوره تا تسویه.
COUPDAYSNC|settle, maturity, freq, [basis]|Days from settlement to next coupon.|روز از تسویه تا کوپن بعدی.
PRICE|settle, maturity, rate, yld, redemption, freq, [basis]|Price per 100 of a coupon bond.|قیمت هر ۱۰۰ واحد اوراق کوپن‌دار.
YIELD|settle, maturity, rate, price, redemption, freq, [basis]|Yield of a coupon bond.|بازده اوراق کوپن‌دار.
DURATION|settle, maturity, rate, yld, freq, [basis]|Macaulay duration.|دیرش مکالی.
MDURATION|settle, maturity, rate, yld, freq, [basis]|Modified duration.|دیرش تعدیل‌شده.
ACCRINT|issue, first_interest, settle, rate, par, freq, [basis]|Accrued interest (issue → settlement).|سود انباشتهٔ دوره‌ای.
ACCRINTM|issue, settle, rate, par, [basis]|Accrued interest paid at maturity.|سود انباشته در سررسید.
PRICEDISC|settle, maturity, discount, redemption, [basis]|Price of a discounted security.|قیمت اوراق تنزیلی.
YIELDDISC|settle, maturity, price, redemption, [basis]|Yield of a discounted security.|بازده اوراق تنزیلی.
PRICEMAT|settle, maturity, issue, rate, yld, [basis]|Price of a security paying at maturity.|قیمت اوراق با پرداخت در سررسید.
YIELDMAT|settle, maturity, issue, rate, price, [basis]|Yield of a security paying at maturity.|بازده اوراق با پرداخت در سررسید.
ODDFPRICE|settle, maturity, issue, first_coupon, rate, yld, redemption, frequency, [basis]|Price per 100 of a security with an odd (short or long) first coupon period.|قیمت هر ۱۰۰ واحد اوراقی که دورهٔ کوپن اول آن کوتاه یا بلند (غیرعادی) است.
ODDFYIELD|settle, maturity, issue, first_coupon, rate, price, redemption, frequency, [basis]|Yield of a security with an odd first coupon period.|بازده اوراقی که دورهٔ کوپن اول آن غیرعادی است.
ODDLPRICE|settle, maturity, last_interest, rate, yld, redemption, frequency, [basis]|Price per 100 of a security with an odd last coupon period.|قیمت هر ۱۰۰ واحد اوراقی که دورهٔ کوپن آخر آن غیرعادی است.
ODDLYIELD|settle, maturity, last_interest, rate, price, redemption, frequency, [basis]|Yield of a security with an odd last coupon period.|بازده اوراقی که دورهٔ کوپن آخر آن غیرعادی است.
COMBIN|number, chosen|Number of combinations.|تعداد ترکیب‌ها.
COMBINA|number, chosen|Combinations with repetition.|ترکیب با تکرار.
PERMUT|number, chosen|Number of permutations.|تعداد جایگشت‌ها.
PERMUTATIONA|number, chosen|Permutations with repetition.|جایگشت با تکرار.
MULTINOMIAL|n1, n2, …|Multinomial coefficient.|ضریب چندجمله‌ای.
FACTDOUBLE|n|Double factorial n!!.|فاکتوریل دوگانه.
SQRTPI|x|Square root of x·π.|ریشهٔ x·π.
CEILING.MATH|x, [significance], [mode]|Round up to a multiple (mode controls negatives).|گرد کردن به بالا به مضرب.
FLOOR.MATH|x, [significance], [mode]|Round down to a multiple.|گرد کردن به پایین به مضرب.
CEILING.PRECISE|x, [significance]|Round up to a multiple regardless of sign.|گرد به بالا به مضرب.
FLOOR.PRECISE|x, [significance]|Round down to a multiple regardless of sign.|گرد به پایین به مضرب.
ISO.CEILING|x, [significance]|Same as CEILING.PRECISE.|مانند CEILING.PRECISE.
DELTA|a, [b]|1 if a equals b.|۱ اگر برابر باشند.
GESTEP|x, [step]|1 if x ≥ step.|۱ اگر x ≥ آستانه.
SINH|x|Hyperbolic sine.|سینوس هذلولی.
COSH|x|Hyperbolic cosine.|کسینوس هذلولی.
TANH|x|Hyperbolic tangent.|تانژانت هذلولی.
ASINH|x|Inverse hyperbolic sine.|وارون سینوس هذلولی.
ACOSH|x|Inverse hyperbolic cosine.|وارون کسینوس هذلولی.
ATANH|x|Inverse hyperbolic tangent.|وارون تانژانت هذلولی.
SEC|x|Secant.|سکانت.
CSC|x|Cosecant.|کسکانت.
COT|x|Cotangent.|کتانژانت.
ACOT|x|Inverse cotangent.|وارون کتانژانت.
ACOTH|x|Inverse hyperbolic cotangent.|وارون کتانژانت هذلولی.
SECH|x|Hyperbolic secant.|سکانت هذلولی.
CSCH|x|Hyperbolic cosecant.|کسکانت هذلولی.
COTH|x|Hyperbolic cotangent.|کتانژانت هذلولی.
ERF|lower, [upper]|Error function.|تابع خطا.
ERF.PRECISE|x|Error function from 0 to x.|تابع خطا.
ERFC|x|Complementary error function.|مکمل تابع خطا.
GAMMALN|x|Natural log of the gamma function.|لگاریتم طبیعی تابع گاما.
GAMMA|x|Gamma function.|تابع گاما.
GAUSS|z|Probability between mean and z (standard normal).|احتمال بین میانگین و z.
PHI|x|Standard normal density.|چگالی نرمال استاندارد.
FISHER|x|Fisher transformation.|تبدیل فیشر.
FISHERINV|y|Inverse Fisher transformation.|وارون تبدیل فیشر.
STANDARDIZE|x, mean, sd|Z-score.|نمرهٔ استاندارد.
GEOMEAN|n1, …|Geometric mean.|میانگین هندسی.
HARMEAN|n1, …|Harmonic mean.|میانگین همساز.
AVEDEV|n1, …|Mean absolute deviation.|میانگین قدرمطلق انحراف.
DEVSQ|n1, …|Sum of squared deviations.|مجموع مربعات انحراف.
KURT|n1, …|Kurtosis (excess).|کشیدگی.
SKEW|n1, …|Sample skewness.|چولگی نمونه.
SKEW.P|n1, …|Population skewness.|چولگی جامعه.
TRIMMEAN|data, proportion|Mean without a share of extreme values.|میانگین پس از حذف مقادیر کرانه.
PEARSON|x, y|Pearson correlation.|همبستگی پیرسون.
SUMX2MY2|x, y|Σ(x²−y²).|Σ(x²−y²).
SUMX2PY2|x, y|Σ(x²+y²).|Σ(x²+y²).
SUMXMY2|x, y|Σ(x−y)².|Σ(x−y)².
SERIESSUM|x, n, m, coefficients|Power series sum.|مجموع سری توانی.
FORECAST.LINEAR|x, known_y, known_x|Linear forecast.|پیش‌بینی خطی.
FORECAST.ETS|target_date, values, timeline, [seasonality], [data_completion], [aggregation]|Forecast with exponential smoothing (trend and repeating pattern). Close to, not identical with, Excel.|پیش‌بینی با هموارسازی نمایی (روند و الگوی تکرارشونده). نزدیک به اکسل ولی نه دقیقاً یکسان.
FORECAST.ETS.CONFINT|target_date, values, timeline, [confidence_level], [seasonality], [data_completion], [aggregation]|Half-width of the prediction interval of FORECAST.ETS.|نصف پهنای بازهٔ پیش‌بینی FORECAST.ETS.
FORECAST.ETS.SEASONALITY|values, timeline, [data_completion], [aggregation]|Length of the repeating pattern found in the data (1 = none).|طول الگوی تکرارشوندهٔ یافت‌شده در داده (۱ = بدون الگو).
FORECAST.ETS.STAT|values, timeline, statistic_type, [seasonality], [data_completion], [aggregation]|A statistic of the ETS model: 1 alpha, 2 beta, 3 gamma, 4 MASE, 5 SMAPE, 6 MAE, 7 RMSE, 8 step size.|یک آمارهٔ مدل ETS: ۱ آلفا، ۲ بتا، ۳ گاما، ۴ MASE، ۵ SMAPE، ۶ MAE، ۷ RMSE، ۸ اندازهٔ گام.
GETPIVOTDATA|data_field, pivot_table, [field1, item1], …|A value from a pivot table: the cell for the given row / column items, or the grand total. Works on pivot sheets made here and tables laid out the same way.|مقداری از جدول محوری: سلول مربوط به ردیف/ستون‌های داده‌شده یا جمع کل. روی جدول‌های محوری ساخته‌شده در برنامه (و جدول‌های هم‌شکل) کار می‌کند.
MODE.SNGL|n1, …|Most frequent value.|مد.
MODE.MULT|n1, …|All most frequent values (spills).|همهٔ مدها (سرریز).
COVAR|x, y|Population covariance.|کوواریانس جامعه.
PERCENTRANK.INC|data, x, [digits]|Percentile rank (inclusive).|رتبهٔ درصدی (شامل).
PERCENTRANK.EXC|data, x, [digits]|Percentile rank (exclusive).|رتبهٔ درصدی (بدون کران‌ها).
PERCENTRANK|data, x, [digits]|Same as PERCENTRANK.INC.|مانند PERCENTRANK.INC.
RANK.AVG|x, data, [order]|Rank, ties get the average rank.|رتبه، تساوی‌ها میانگین رتبه.
PROB|x_range, prob_range, lower, [upper]|Probability of a range of values.|احتمال بازهٔ مقادیر.
MAXA|v1, …|Max counting text as 0, TRUE as 1.|بیشینه با متن=۰.
MINA|v1, …|Min counting text as 0, TRUE as 1.|کمینه با متن=۰.
AVERAGEA|v1, …|Average counting text as 0.|میانگین با متن=۰.
STDEVA|v1, …|Sample SD counting text as 0.|انحراف معیار نمونه با متن=۰.
STDEVPA|v1, …|Population SD counting text as 0.|انحراف معیار جامعه با متن=۰.
VARA|v1, …|Sample variance counting text as 0.|واریانس نمونه با متن=۰.
VARPA|v1, …|Population variance counting text as 0.|واریانس جامعه با متن=۰.
ISNONTEXT|value|TRUE if not text.|درست اگر متن نباشد.
TYPE|value|Type code (1 number, 2 text, 4 logical, 16 error, 64 array).|کد نوع مقدار.
ERROR.TYPE|error|Number of an error value.|شمارهٔ نوع خطا.
TIMEVALUE|text|Time text → fraction of a day.|متن زمان → کسری از روز.
DAYS360|start, end, [european]|Days on a 360-day year.|روز بر مبنای سال ۳۶۰ روزه.
MDETERM|matrix|Determinant (Excel name).|دترمینان.
BINOM.DIST|k, n, p, cumulative|Binomial distribution.|توزیع دوجمله‌ای.
BINOMDIST|k, n, p, cumulative|Legacy BINOM.DIST.|نام قدیمی BINOM.DIST.
BINOM.DIST.RANGE|n, p, s, [s2]|Binomial probability of a range.|احتمال دوجمله‌ای بازه.
BINOM.INV|n, p, alpha|Smallest k with cumulative ≥ alpha.|کوچک‌ترین k با تجمعی ≥ آلفا.
CRITBINOM|n, p, alpha|Legacy BINOM.INV.|نام قدیمی BINOM.INV.
POISSON.DIST|k, mean, cumulative|Poisson distribution.|توزیع پواسون.
POISSON|k, mean, cumulative|Legacy POISSON.DIST.|نام قدیمی.
NEGBINOM.DIST|failures, successes, p, cumulative|Negative binomial.|دوجمله‌ای منفی.
NEGBINOMDIST|failures, successes, p|Legacy negative binomial (pmf).|نام قدیمی.
HYPGEOM.DIST|k, n, K, N, cumulative|Hypergeometric distribution.|توزیع فوق‌هندسی.
HYPGEOMDIST|k, n, K, N|Legacy hypergeometric (pmf).|نام قدیمی.
EXPON.DIST|x, lambda, cumulative|Exponential distribution.|توزیع نمایی.
EXPONDIST|x, lambda, cumulative|Legacy EXPON.DIST.|نام قدیمی.
WEIBULL.DIST|x, alpha, beta, cumulative|Weibull distribution.|توزیع وایبول.
WEIBULL|x, alpha, beta, cumulative|Legacy WEIBULL.DIST.|نام قدیمی.
GAMMA.DIST|x, alpha, beta, cumulative|Gamma distribution.|توزیع گاما.
GAMMADIST|x, alpha, beta, cumulative|Legacy GAMMA.DIST.|نام قدیمی.
GAMMA.INV|p, alpha, beta|Inverse gamma distribution.|وارون توزیع گاما.
GAMMAINV|p, alpha, beta|Legacy GAMMA.INV.|نام قدیمی.
BETA.DIST|x, alpha, beta, cumulative, [A], [B]|Beta distribution.|توزیع بتا.
BETA.INV|p, alpha, beta, [A], [B]|Inverse beta distribution.|وارون توزیع بتا.
BETAINV|p, alpha, beta, [A], [B]|Legacy BETA.INV.|نام قدیمی.
CHISQ.DIST|x, df, cumulative|Chi-square distribution (left).|توزیع کای‌دو.
CHISQ.DIST.RT|x, df|Chi-square right tail.|دم راست کای‌دو.
CHISQ.INV|p, df|Inverse chi-square (left).|وارون کای‌دو.
CHISQ.INV.RT|p, df|Inverse chi-square (right tail).|وارون کای‌دو دم راست.
CHIDIST|x, df|Legacy CHISQ.DIST.RT.|نام قدیمی.
CHIINV|p, df|Legacy CHISQ.INV.RT.|نام قدیمی.
CHISQ.TEST|actual, expected|Chi-square test p-value.|مقدار p آزمون کای‌دو.
CHITEST|actual, expected|Legacy CHISQ.TEST.|نام قدیمی.
F.DIST|x, df1, df2, cumulative|F distribution (left).|توزیع F.
F.DIST.RT|x, df1, df2|F distribution right tail.|دم راست F.
F.INV|p, df1, df2|Inverse F (left).|وارون F.
F.INV.RT|p, df1, df2|Inverse F (right tail).|وارون F دم راست.
FDIST|x, df1, df2|Legacy F.DIST.RT.|نام قدیمی.
FINV|p, df1, df2|Legacy F.INV.RT.|نام قدیمی.
F.TEST|array1, array2|Two-tailed F-test p-value.|مقدار p آزمون F.
FTEST|array1, array2|Legacy F.TEST.|نام قدیمی.
LOGNORM.DIST|x, mean, sd, cumulative|Lognormal distribution.|توزیع لگ‌نرمال.
LOGNORM.INV|p, mean, sd|Inverse lognormal.|وارون لگ‌نرمال.
LOGNORMDIST|x, mean, sd|Legacy lognormal CDF.|نام قدیمی.
LOGINV|p, mean, sd|Legacy LOGNORM.INV.|نام قدیمی.
NORMDIST|x, mean, sd, cumulative|Legacy NORM.DIST.|نام قدیمی.
NORMINV|p, mean, sd|Legacy NORM.INV.|نام قدیمی.
NORMSDIST|z|Legacy standard normal CDF.|نام قدیمی.
NORMSINV|p|Legacy NORM.S.INV.|نام قدیمی.
Z.TEST|array, x, [sigma]|One-tailed z-test p-value.|مقدار p آزمون z.
ZTEST|array, x, [sigma]|Legacy Z.TEST.|نام قدیمی.
CONFIDENCE.T|alpha, sd, n|Confidence interval half-width (t).|نصف پهنای بازهٔ اطمینان (t).
CONFIDENCE|alpha, sd, n|Legacy CONFIDENCE.NORM.|نام قدیمی.
TTEST|a1, a2, tails, type|Legacy T.TEST.|نام قدیمی.
TDIST|x, df, tails|Legacy t distribution.|نام قدیمی.
TINV|p, df|Legacy T.INV.2T.|نام قدیمی.
PDURATION|rate, pv, fv|Periods to reach a value.|دوره‌ها تا رسیدن به مقدار.
RRI|n, pv, fv|Equivalent growth rate per period.|نرخ رشد معادل.
FVSCHEDULE|principal, rates|Future value with variable rates.|ارزش آتی با نرخ‌های متغیر.
ISPMT|rate, per, nper, pv|Interest of a period (straight principal).|سود دورهٔ مشخص.
DOLLARDE|fractional, fraction|Fractional dollar → decimal.|کسری → اعشاری.
DOLLARFR|decimal, fraction|Decimal → fractional dollar.|اعشاری → کسری.
CUMIPMT|rate, nper, pv, start, end, type|Cumulative interest paid.|مجموع سود پرداختی.
CUMPRINC|rate, nper, pv, start, end, type|Cumulative principal paid.|مجموع اصل پرداختی.
DISC|settle, maturity, price, redemption, [basis]|Discount rate of a security.|نرخ تنزیل اوراق.
INTRATE|settle, maturity, investment, redemption, [basis]|Interest rate of a fully invested security.|نرخ سود اوراق.
RECEIVED|settle, maturity, investment, discount, [basis]|Amount received at maturity.|مبلغ دریافتی در سررسید.
TBILLPRICE|settle, maturity, discount|Treasury bill price per 100.|قیمت اوراق خزانه.
TBILLYIELD|settle, maturity, price|Treasury bill yield.|بازده اوراق خزانه.
TBILLEQ|settle, maturity, discount|Bond-equivalent yield of a T-bill.|بازده معادل اوراق قرضه.
DSUM|database, field, criteria|Sum of matching records.|جمع رکوردهای منطبق.
DAVERAGE|database, field, criteria|Average of matching records.|میانگین رکوردهای منطبق.
DCOUNT|database, field, criteria|Count of numbers in matching records.|شمار اعداد منطبق.
DCOUNTA|database, field, criteria|Count of non-empty matching cells.|شمار غیرخالی منطبق.
DMAX|database, field, criteria|Maximum of matching records.|بیشینهٔ منطبق.
DMIN|database, field, criteria|Minimum of matching records.|کمینهٔ منطبق.
DGET|database, field, criteria|The single matching value (#NUM! if several).|تنها مقدار منطبق.
DPRODUCT|database, field, criteria|Product of matching records.|ضرب منطبق.
DSTDEV|database, field, criteria|Sample SD of matching records.|انحراف معیار نمونه.
DSTDEVP|database, field, criteria|Population SD of matching records.|انحراف معیار جامعه.
DVAR|database, field, criteria|Sample variance of matching records.|واریانس نمونه.
DVARP|database, field, criteria|Population variance of matching records.|واریانس جامعه.
COMPLEX|re, im, [suffix]|Build a complex number text.|ساخت عدد مختلط.
IMREAL|z|Real part.|بخش حقیقی.
IMAGINARY|z|Imaginary part.|بخش موهومی.
IMABS|z|Modulus.|قدر مطلق.
IMARGUMENT|z|Argument (angle).|آرگومان (زاویه).
IMCONJUGATE|z|Conjugate.|مزدوج.
IMSUM|z1, …|Sum of complex numbers.|جمع مختلط.
IMSUB|z1, z2|Difference.|تفاضل مختلط.
IMPRODUCT|z1, …|Product.|ضرب مختلط.
IMDIV|z1, z2|Quotient.|تقسیم مختلط.
IMSQRT|z|Square root.|ریشهٔ دوم مختلط.
IMEXP|z|e^z.|e به توان z.
IMLN|z|Natural log.|لگاریتم طبیعی مختلط.
IMPOWER|z, n|z^n.|توان مختلط.
MINVERSE|matrix|Inverse of a square matrix.|معکوس ماتریس مربعی.
MUNIT|n|Identity matrix of size n.|ماتریس همانی n×n.
TAKE|array, rows, [cols]|First or last rows/columns of an array.|سطرها/ستون‌های ابتدا یا انتهای آرایه.
DROP|array, rows, [cols]|Removes rows/columns from the start or end.|حذف سطرها/ستون‌ها از ابتدا یا انتها.
VSTACK|array1, array2, …|Stacks arrays vertically.|چیدن آرایه‌ها زیر هم.
HSTACK|array1, array2, …|Stacks arrays horizontally.|چیدن آرایه‌ها کنار هم.
CHOOSECOLS|array, col1, …|Picks columns from an array.|انتخاب ستون‌ها از آرایه.
CHOOSEROWS|array, row1, …|Picks rows from an array.|انتخاب سطرها از آرایه.
TOCOL|array, [ignore], [by_col]|Array to a single column.|تبدیل آرایه به یک ستون.
TOROW|array, [ignore], [by_col]|Array to a single row.|تبدیل آرایه به یک سطر.
WRAPROWS|vector, wrap_count, [pad]|Wraps a vector into rows.|شکستن بردار به سطرهایی با طول مشخص.
WRAPCOLS|vector, wrap_count, [pad]|Wraps a vector into columns.|شکستن بردار به ستون‌هایی با طول مشخص.
EXPAND|array, rows, [cols], [pad]|Expands an array to a size.|بزرگ‌کردن آرایه تا اندازهٔ مشخص.
BESSELI|x, n|Modified Bessel function In(x).|تابع بسل اصلاح‌شده In(x).
BESSELJ|x, n|Bessel function Jn(x).|تابع بسل Jn(x).
BESSELK|x, n|Modified Bessel function Kn(x) (x > 0).|تابع بسل اصلاح‌شده Kn(x) (x بزرگ‌تر از ۰).
BESSELY|x, n|Bessel function Yn(x) (x > 0).|تابع بسل Yn(x) (x بزرگ‌تر از ۰).
BIN2OCT|text, [places]|Binary to octal.|دودویی به هشت‌هشتی.
OCT2BIN|text, [places]|Octal to binary.|هشت‌هشتی به دودویی.
OCT2HEX|text, [places]|Octal to hexadecimal.|هشت‌هشتی به شانزده‌شانزدهی.
HEX2OCT|text, [places]|Hexadecimal to octal.|شانزده‌شانزدهی به هشت‌هشتی.
PERCENTOF|subset, total|Sum of subset as a share of the sum of total.|سهم مجموع زیرمجموعه از مجموع کل.
PCTCHANGE|new, old|Relative change from old to new, e.g. 0.25 = +25 % (format the cell as %). Old = 0 gives #DIV/0!.|درصد تغییر از قدیم به جدید، مثلاً ۰٫۲۵ یعنی ۲۵٪ افزایش (سلول را درصد کنید). اگر قدیم صفر باشد #DIV/0! می‌دهد.
BETADIST|x, alpha, beta, [A], [B]|Cumulative beta distribution (older name of BETA.DIST).|توزیع بتای تجمعی (نام قدیمی BETA.DIST).
LOGEST|known_y, [known_x], [const], [stats]|Exponential curve y = b·m^x: returns m and b.|برازش منحنی نمایی y = b·m^x؛ مقادیر m و b را برمی‌گرداند.
ISREF|value|TRUE when the argument is a cell reference.|اگر آرگومان ارجاع به سلول باشد درست است.
AREAS|reference|Number of areas in a reference.|تعداد ناحیه‌های یک ارجاع.
CELL|info_type, [reference]|Information about a cell: "address", "row", "col", "contents" or "type".|اطلاعات یک سلول: «address»، «row»، «col»، «contents» یا «type».
TRIMRANGE|range, [trim_rows], [trim_cols]|Removes empty rows/columns from the edges of a range (0 none, 1 start, 2 end, 3 both).|حذف سطرها و ستون‌های خالی لبهٔ محدوده (۰ هیچ، ۱ ابتدا، ۲ انتها، ۳ هر دو).
IMSIN|z|Sine of a complex number.|سینوس عدد مختلط.
IMCOS|z|Cosine of a complex number.|کسینوس عدد مختلط.
IMTAN|z|Tangent of a complex number.|تانژانت عدد مختلط.
IMCOT|z|Cotangent of a complex number.|کتانژانت عدد مختلط.
IMSEC|z|Secant of a complex number.|سکانت عدد مختلط.
IMCSC|z|Cosecant of a complex number.|کسکانت عدد مختلط.
IMSINH|z|Hyperbolic sine of a complex number.|سینوس هیپربولیک عدد مختلط.
IMCOSH|z|Hyperbolic cosine of a complex number.|کسینوس هیپربولیک عدد مختلط.
IMSECH|z|Hyperbolic secant of a complex number.|سکانت هیپربولیک عدد مختلط.
IMCSCH|z|Hyperbolic cosecant of a complex number.|کسکانت هیپربولیک عدد مختلط.
IMLOG10|z|Base-10 logarithm of a complex number.|لگاریتم در مبنای ۱۰ عدد مختلط.
IMLOG2|z|Base-2 logarithm of a complex number.|لگاریتم در مبنای ۲ عدد مختلط.
LEFTB|text, [num_bytes]|Like LEFT (counts characters; no double-byte languages here).|مانند LEFT (بر پایهٔ نویسه).
RIGHTB|text, [num_bytes]|Like RIGHT.|مانند RIGHT.
MIDB|text, start, length|Like MID.|مانند MID.
LENB|text|Like LEN.|مانند LEN.
FINDB|find_text, within_text, [start]|Like FIND.|مانند FIND.
SEARCHB|find_text, within_text, [start]|Like SEARCH.|مانند SEARCH.
REPLACEB|old_text, start, length, new_text|Like REPLACE.|مانند REPLACE.
PHONETIC|reference|Text of the cell (no furigana).|متن سلول (بدون فوریگانا).
ENCODEURL|text|Encodes text for use in a web address.|رمزگذاری متن برای استفاده در نشانی وب.
ASC|text|Full-width Latin letters/digits to normal width.|تبدیل حروف و ارقام لاتین تمام‌عرض به عرض معمولی.
DBCS|text|Normal-width Latin letters/digits to full width.|تبدیل حروف و ارقام لاتین به تمام‌عرض.
JIS|text|Same as DBCS.|مانند DBCS.
FORMATNUMBER|value, [digits], [leading_zero], [parentheses], [group]|Formats a number as text with thousands separators.|قالب‌بندی عدد به متن با جداکنندهٔ هزارگان.
AMORLINC|cost, date_purchased, first_period, salvage, period, rate, [basis]|French straight-line depreciation for a period.|استهلاک خطی (روش فرانسوی) برای یک دوره.
AMORDEGRC|cost, date_purchased, first_period, salvage, period, rate, [basis]|French declining-balance depreciation for a period.|استهلاک نزولی (روش فرانسوی) برای یک دوره.
VDB|cost, salvage, life, start_period, end_period, [factor], [no_switch]|Depreciation between two periods (declining balance, switching to straight line).|استهلاک بین دو دوره (نزولی با تغییر به خط مستقیم).
WEBSERVICE|url|Text returned by a web address (needs Internet functions turned on in About). Shows #GETTING_DATA while loading.|متنی که یک نشانی وب برمی‌گرداند (در «دربارهٔ ما» باید توابع اینترنتی روشن باشد). هنگام بارگیری #GETTING_DATA نشان می‌دهد.
IRNATIONALID|code|TRUE when the text is a valid Iranian national ID: 10 digits, not all the same, and the check digit is correct. Persian digits work. (Other countries use other rules.)|درست اگر کد ملی ایران معتبر باشد: ۱۰ رقم، نه همه یکسان، و رقم کنترل درست. ارقام فارسی هم پذیرفته می‌شود. (کشورهای دیگر قاعدهٔ دیگری دارند.)
TRKIMLIK|code|TRUE when the text is a valid Turkish ID number (TC Kimlik): 11 digits, not starting with 0, and both check digits correct.|درست اگر شمارهٔ ملی ترکیه (TC Kimlik) معتبر باشد: ۱۱ رقم، نه با صفر شروع شود، و دو رقم کنترل درست.
USSSN|code|TRUE when the text is a valid US Social Security number, like 123-45-6789 or 123456789 (area not 000, 666 or 9xx; group not 00; serial not 0000).|درست اگر شمارهٔ تأمین اجتماعی آمریکا معتبر باشد، مثل 123-45-6789 یا 123456789 (بخش اول نه ۰۰۰ و ۶۶۶ و ۹xx، دوم نه ۰۰، سوم نه ۰۰۰۰).
INAADHAAR|code|TRUE when the text is a valid Indian Aadhaar number: 12 digits (spaces allowed), not starting with 0 or 1, last digit a correct Verhoeff check digit.|درست اگر شمارهٔ آدهار هند معتبر باشد: ۱۲ رقم (فاصله مجاز)، نه با ۰ یا ۱ شروع شود، رقم آخر رقم کنترل Verhoeff درست.
BRCPF|code|TRUE when the text is a valid Brazilian CPF, like 529.982.247-25: 11 digits, not all the same, two correct check digits.|درست اگر CPF برزیل معتبر باشد، مثل 529.982.247-25: ۱۱ رقم، همه یکی نباشند، دو رقم کنترل درست.
IMAGE|url, [alt]|Shows a picture from a web address (needs Internet functions turned on in About) or an embedded data:image address. Off: shows the alt text.|تصویری از یک نشانی وب (در «دربارهٔ ما» باید توابع اینترنتی روشن باشد) یا نشانی data:image نشان می‌دهد. وقتی خاموش است، متن جایگزین را نشان می‌دهد.
FILTERXML|xml, xpath|Picks values out of XML text with an XPath expression (e.g. of WEBSERVICE).|استخراج مقدار از متن XML با عبارت XPath (مثلاً خروجی WEBSERVICE).
TRANSLATE|text, [source], [target]|Translates text (needs Internet functions). Languages are codes such as en, fa, de; source is detected when left out, target defaults to the app language.|ترجمهٔ متن (نیاز به توابع اینترنتی). زبان‌ها کد مثل en، fa، de هستند؛ مبدأ در صورت نبودن تشخیص داده می‌شود و مقصد زبان برنامه است.
DETECTLANGUAGE|text|Guesses the language code of a text (works offline; by script and common words).|حدس کد زبان یک متن (آفلاین؛ بر اساس خط و واژه‌های رایج).
STOCKHISTORY|symbol, start, [end], [interval], [headers], [props…]|Historical prices from Stooq (needs Internet functions). interval 0 day/1 week/2 month; props 0 Date, 1 Close, 2 Open, 3 High, 4 Low, 5 Volume.|قیمت‌های تاریخی از Stooq (نیاز به توابع اینترنتی). interval ۰ روز/۱ هفته/۲ ماه؛ props ۰ تاریخ، ۱ پایانی، ۲ بازگشایی، ۳ بیشینه، ۴ کمینه، ۵ حجم.
EUROCONVERT|number, source, target, [full_precision], [triangulation]|Converts between the euro and the old euro-zone currencies (DEM, FRF, ITL, …) at the fixed rates.|تبدیل بین یورو و ارزهای قدیمی منطقهٔ یورو (DEM، FRF، ITL، …) با نرخ‌های ثابت.
INFO|type_text|System information: "osversion", "recalc", "release", "system", "origin", "directory".|اطلاعات سیستم: «osversion»، «recalc»، «release»، «system»، «origin»، «directory».
BAHTTEXT|number|Writes an amount in Thai baht words.|مبلغ را به حروف بات تایلند می‌نویسد.
AI|prompt, [context…]|Asks the AI service you chose (About → AI service, with your own API key). context = cells or ranges sent along with the prompt. The answer is remembered on this device.|از سرویس هوش مصنوعی‌ای که خودتان انتخاب کرده‌اید می‌پرسد («دربارهٔ ما ← سرویس هوش مصنوعی» با کلید API خودتان). context = سلول‌ها یا محدوده‌هایی که همراه پرسش فرستاده می‌شوند. پاسخ روی همین دستگاه نگه داشته می‌شود.
COPILOT|prompt, [context…]|Same as AI.|مانند AI.
AI_LIST|prompt, [context…]|Like AI, but the answer is spread down the column, one item per cell.|مانند AI، ولی پاسخ در ستون پخش می‌شود و هر مورد در یک سلول می‌آید.
RANDARRAY|[rows], [cols], [min], [max], [integer]|Array of random numbers.|آرایه‌ای از اعداد تصادفی.
SUDOKU|[difficulty], [seed]|A 9×9 Sudoku puzzle with exactly one solution (empty cells are blank). difficulty: 1/easy, 2/medium, 3/hard, 4/expert. Same seed = same puzzle; no seed = a new puzzle each recalculation. Copy → Paste values to play.|یک جدول سودوکوی ۹×۹ با یک جواب یکتا (خانه‌های خالی تهی‌اند). difficulty: ۱/easy، ۲/medium، ۳/hard، ۴/expert. seed یکسان = جدول یکسان؛ بدون seed با هر محاسبه جدول تازه. برای بازی: کپی ← چسباندن مقادیر.
SUDOKU_SOLVE|grid|Solves a 9×9 Sudoku grid (blank or 0 = empty). #NUM! when it has no solution.|حل جدول سودوکوی ۹×۹ (خالی یا ۰ = خانهٔ خالی). اگر جواب نداشته باشد #NUM!.
XMATCH|value, array, [match_mode], [search_mode]|Position of a value (exact/approximate, either direction).|جایگاه یک مقدار (دقیق/تقریبی، از هر جهت).
TEXTSPLIT|text, col_delim, [row_delim]|Splits text into an array.|شکستن متن به آرایه.
TEXTBEFORE|text, delimiter, [n]|Text before a delimiter.|متن پیش از جداکننده.
TEXTAFTER|text, delimiter, [n]|Text after a delimiter.|متن پس از جداکننده.
ARRAYTOTEXT|array, [format]|Array as text.|تبدیل آرایه به متن.
VALUETOTEXT|value, [format]|Value as text.|تبدیل مقدار به متن.
REGEXTEST|text, pattern|Whether text matches a regular expression.|بررسی تطابق متن با عبارت منظم.
REGEXEXTRACT|text, pattern|Extracts matches of a regular expression.|استخراج تطابق‌های عبارت منظم.
REGEXREPLACE|text, pattern, replacement|Replaces matches of a regular expression.|جایگزینی تطابق‌های عبارت منظم.
NUMBERVALUE|text, [decimal], [group]|Text to number with explicit separators.|تبدیل متن به عدد با جداکنندهٔ مشخص.
DOLLAR|number, [decimals]|Number as currency text.|عدد به‌صورت متن پولی.
UNICODE|text|Code point of the first character.|کد یونیکد نویسهٔ اول.
UNICHAR|number|Character of a Unicode code point.|نویسه با کد یونیکد.
BASE|number, radix, [min_length]|Number in another base as text.|عدد در مبنای دیگر به‌صورت متن.
DECIMAL|text, radix|Text in a base to a decimal number.|متنِ یک مبنا به عدد ده‌دهی.
ROMAN|number|Roman numeral.|عدد رومی.
ARABIC|text|Roman numeral to number.|تبدیل عدد رومی به عدد.
BITAND|a, b|Bitwise AND.|«و» بیتی.
BITOR|a, b|Bitwise OR.|«یا» بیتی.
BITXOR|a, b|Bitwise XOR.|«یای انحصاری» بیتی.
BITLSHIFT|number, shift|Bit shift left.|شیفت بیتی به چپ.
BITRSHIFT|number, shift|Bit shift right.|شیفت بیتی به راست.
DEC2BIN|number, [places]|Decimal to binary.|ده‌دهی به دودویی.
DEC2OCT|number, [places]|Decimal to octal.|ده‌دهی به هشت‌هشتی.
DEC2HEX|number, [places]|Decimal to hexadecimal.|ده‌دهی به شانزده‌شانزدهی.
BIN2DEC|text|Binary to decimal.|دودویی به ده‌دهی.
OCT2DEC|text|Octal to decimal.|هشت‌هشتی به ده‌دهی.
HEX2DEC|text|Hexadecimal to decimal.|شانزده‌شانزدهی به ده‌دهی.
BIN2HEX|text, [places]|Binary to hexadecimal.|دودویی به شانزده‌شانزدهی.
HEX2BIN|text, [places]|Hexadecimal to binary.|شانزده‌شانزدهی به دودویی.
CONVERT|number, from_unit, to_unit|Converts between units (m, km, kg, C, F, …).|تبدیل واحد (m، km، kg، C، F و …).
AGGREGATE|function, options, ref1, …|Summary function (1–19) that can ignore errors/hidden values.|تابع خلاصه‌ساز (۱ تا ۱۹) با امکان نادیده‌گرفتن خطاها.
LET|name1, value1, …, calculation|Names values inside a formula so they are calculated once and reused.|نام‌گذاری مقدارها درون یک فرمول تا یک بار محاسبه و چندبار استفاده شوند.
LAMBDA|parameter1, …, calculation|Makes your own function (use it with MAP, REDUCE… or give it a name with LET).|ساخت تابع دلخواه (با MAP و REDUCE یا با نام‌گذاری در LET استفاده می‌شود).
ISOMITTED|argument|Inside a LAMBDA: TRUE when the caller left this argument out.|داخل LAMBDA: وقتی صدازننده این آرگومان را نداده باشد درست است.
MAP|array1, [array2], …, lambda|Applies a LAMBDA to every item and returns an array of the same shape.|اجرای یک LAMBDA روی تک‌تک عضوها و برگرداندن آرایه‌ای هم‌شکل.
REDUCE|[initial], array, lambda|Folds an array into one value with a LAMBDA.|تبدیل آرایه به یک مقدار با یک LAMBDA تجمعی.
SCAN|[initial], array, lambda|Like REDUCE but returns every intermediate result.|مانند REDUCE ولی همهٔ نتیجه‌های میانی را برمی‌گرداند.
BYROW|array, lambda|Applies a LAMBDA to each row; returns one value per row.|اجرای LAMBDA روی هر سطر و برگرداندن یک مقدار برای هر سطر.
BYCOL|array, lambda|Applies a LAMBDA to each column; returns one value per column.|اجرای LAMBDA روی هر ستون و برگرداندن یک مقدار برای هر ستون.
MAKEARRAY|rows, cols, lambda|Builds an array by calling a LAMBDA for every position.|ساخت آرایه با فراخوانی LAMBDA برای هر خانه.
OFFSET|reference, rows, cols, [height], [width]|A range moved by a number of rows and columns from a starting reference.|محدوده‌ای که به‌اندازهٔ چند سطر و ستون از مبدأ جابه‌جا شده است.
ISFORMULA|reference|TRUE when the cell holds a formula.|درست اگر سلول فرمول داشته باشد.
FORMULATEXT|reference|The formula of a cell as text (#N/A if it has none).|متن فرمول سلول (اگر فرمول نداشته باشد #N/A).
SHEET|[value]|Number of a sheet (this sheet if omitted).|شمارهٔ یک شیت (بدون آرگومان: شیت جاری).
SHEETS|[reference]|Number of sheets in the workbook.|تعداد شیت‌های کاربرگ.
GROUPBY|row_fields, values, function, [field_headers], [total_depth], [sort_order], [filter_array]|Groups rows by the row fields and aggregates the values with a function (SUM, a LAMBDA…); HSTACK(SUM,COUNT) gives several functions side by side, one column per value and function.|گروه‌بندی سطرها بر اساس ستون‌های گروه و تجمیع مقدارها با یک تابع (SUM، یک LAMBDA و …)؛ با HSTACK(SUM,COUNT) چند تابع کنار هم می‌آیند، برای هر مقدار و هر تابع یک ستون.
PIVOTBY|row_fields, col_fields, values, function, [field_headers], [row_total_depth], [row_sort_order], [col_total_depth], [col_sort_order], [filter_array]|Pivot table made by a formula: rows × columns aggregated with a function (HSTACK(SUM,COUNT) for several, one column each).|جدول محوری ساخته‌شده با فرمول: سطر × ستون با تجمیع یک تابع (با HSTACK(SUM,COUNT) چند تابع، برای هر کدام یک ستون).
`;

const TABLE: Record<string, FnDoc> = {};
for (const line of RAW.split('\n')) {
  const p = line.split('|');
  if (p.length < 4) continue;
  const [name, sig, en, fa] = p;
  const params: FnParamDoc[] = [];
  for (const raw of sig.split(',').map((x) => x.trim()).filter(Boolean)) {
    if (raw === '…') { if (params.length) params[params.length - 1].variadic = true; continue; }
    const optional = raw.startsWith('[');
    const nm = raw.replace(/[[\]]/g, '');
    params.push({ name: nm, optional });
  }
  TABLE[name] = { sig: `${name}(${sig})`, en, fa, params };
}

const baseName = (n: string) => n.replace(/\d+$/, '');
/** Description for a parameter: its own, else from the shared name table. */
export function paramHelp(p: FnParamDoc): [string, string] | null {
  if (p.en || p.fa) return [p.en ?? p.fa ?? '', p.fa ?? p.en ?? ''];
  const b = baseName(p.name);
  return PARAM_HELP[p.name] ?? PARAM_HELP[b] ?? (/range|array|ref/.test(b) ? PARAM_HELP.range : /criteria/.test(b) ? PARAM_HELP.criteria : /^(logical|test)/.test(b) ? PARAM_HELP.test : null);
}

/** Documentation of a built-in function (undefined for unknown names). */
export function docOf(name: string): FnDoc | undefined {
  const u = name.toUpperCase();
  return custom[u] ?? TABLE[u];
}

let custom: Record<string, FnDoc> = {};
/** Custom functions (macros) register their documentation here so hints and the function box can show it. */
export function setCustomDocs(list: [string, FnDoc][]): void {
  custom = Object.fromEntries(list);
}

export const DOC_NAMES = Object.keys(TABLE);
