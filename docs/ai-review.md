# Review AI edits before applying them

Select **AI Assist** in the professional summary, work experience or project description editor. The review window shows the original field and an editable suggestion. Choose **Keep original** to discard the draft, or edit it and choose **Apply changes**.

For example, if a draft changes “Improved page speed” to “Reduced load time by 35%”, remove the figure or verify it against your measurements. The editor asks you to confirm new numeric values before applying the text. Editing the draft resets confirmation. If the resume changed while the request was in flight, request a fresh suggestion.

## What the comparison checks

The browser compares numeric tokens in the current field and draft. It can flag a new percentage, date, amount or count. It cannot verify the meaning of a number, distinguish every locale or detect all unsupported claims. Always review employers, dates, skills and outcomes. The generation request uses the existing AI service and credit rules. Discarding a suggestion does not reverse a completed generation.

## Product context

| Reference | Workflow to learn from | Design choice in Resuvio |
| --- | --- | --- |
| [OpenResume](https://github.com/xitanggg/open-resume) | Local parsing and preview | Compare draft numbers in the browser without another model request. |
| [Resume Matcher](https://github.com/srbhr/Resume-Matcher) | Tailor an editable copy to a job | Preserve the original field until the candidate accepts a change. |
| [Reactive Resume](https://github.com/reactive-resume/reactive-resume/releases) | Review application materials before sending | Bring the review step into the field editor where a new claim first appears. |

These comparisons describe selected workflows. They do not establish feature exclusivity.
