# Editing the website

This guide is for changing the words, photos and links on the Where Grace Abounds
website. You don't need any technical knowledge. Everything happens on the GitHub
website, in your browser.

> **Good to know:** saving a change publishes it to the live site within a couple of
> minutes. If you make a typo that would break the page, the site **won't update**
> and the old version stays up. Nothing breaks for visitors.

---

## Before you start

You need a GitHub account with access to the website's repository. Ask the site
owner to invite you if you don't have one.

The repository is at **<https://github.com/desiregasagara/wheregraceaboundsv1>**.

---

## Where everything is

| To change…                                                                     | Open this file                  |
| ------------------------------------------------------------------------------ | ------------------------------- |
| Any text on the homepage, the next gathering's date, seats left, button labels | `src/content/home.yaml`         |
| Social media links, the contact email, the footer text                         | `src/content/site.yaml`         |
| The privacy policy                                                             | `src/pages/privacy.md`          |
| Photos                                                                         | the `src/content/images` folder |

The text in `home.yaml` runs in the same order as the page, from top to bottom, and
each part has a note above it explaining what it is.

---

## Changing text

1. Go to the repository, open the `src` folder, then `content`, then `home.yaml`.
2. Click the **pencil icon** (✏️, "Edit this file") near the top right.
3. Find the text you want to change and type over it.
4. Click **Commit changes…** (the green button), write a short note such as "Update
   next gathering date", and click **Commit changes** again.

The live site updates within a couple of minutes.

### The rules for these files

These files use a simple format called YAML. Three rules cover almost everything:

1. **Change only the text after the colon.** In `heading: The rhythm of an evening`,
   leave `heading:` alone and change `The rhythm of an evening`.
2. **Keep the spaces at the start of each line exactly as they are.** They show which
   section a line belongs to.
3. **If your text contains a colon (`:`), or starts with a quote mark, put the whole
   text in double quotes**, like this:
   `intro: "You don't need a show-home: just a kettle."`

### Before each gathering

Update the `nextGathering` section near the top of `home.yaml`:

```yaml
nextGathering:
  date: Friday, October 9
  time: 7:30 PM
  seatsLeft: 4
  seatsTotal: 18
```

As RSVPs come in (see [Seeing RSVPs and sign-ups](#seeing-rsvps-and-sign-ups)), lower `seatsLeft`. It must be a plain number, with no
words. The RSVP button and the email subjects update by themselves.

### Adding or removing a list item

Some sections are lists, such as the three pillars, the steps of the evening and the
host roles. Each item starts with `- `. To add one, copy an existing item, including
its `- ` line and the indented lines under it, paste it below, and edit the text. To
remove one, delete the whole item.

---

## Seeing RSVPs and sign-ups

Everything people send through the website is stored in **Kit**. Log in at
<https://app.kit.com> and go to **Grow → Subscribers**.

- Filter by form to see each list:
  - **Gatherings & hosting:** everyone who RSVPed, joined a waitlist or offered to
    host. The `form_type` field says which (RSVP, Waitlist or Hosting interest), and
    `gathering` says which date they're coming to.
  - **Mailing list:** people who signed up for news and confirmed by email. `city`
    shows where they are.
- To see who's coming to a particular gathering, filter Gatherings & hosting
  subscribers by the `gathering` field.
- To get an email when someone new arrives, turn on **Settings → Notifications →
  Subscribes**. Kit sends these in an hourly batch.
- **Only send broadcasts to Mailing list subscribers.** People in Gatherings &
  hosting agreed to hear about their gathering, not to receive news.

Some people may email their details to hello@wheregraceabounds.com instead. The
website offers that if a form ever fails to send, so check the inbox too.

---

## Changing a photo

1. Open `src/content/images` and click **Add file → Upload files**. Upload the new
   photo. JPG or PNG, ideally at least 1600 pixels wide. The site makes smaller
   copies for phones automatically.
2. Commit the upload.
3. Open `home.yaml` and change the image line to the new file name, keeping the
   `./images/` at the start:
   `image: ./images/your-new-photo.jpg`
4. Update `imageAlt` to describe the new photo in a sentence, for people who use
   screen readers.

---

## Editing the privacy policy

Open `src/pages/privacy.md`. Write normally. A line starting with `## ` is a heading,
a line starting with `- ` is a bullet point, and `**bold**` makes text bold. Update
the `updated:` date at the top whenever you change something.

---

## If the site didn't update

If a few minutes pass and your change isn't live, the most likely cause is a typo
that broke the file's format: usually a missing space at the start of a line, or a
colon in text that isn't wrapped in quotes.

1. Go back to the file on GitHub. Next to your change there's a small **red ✗**.
   Click it, then **Details**, to see the error. It names the line or field that's
   wrong.
2. Fix it and commit again.
3. If you're stuck, contact the site owner. The live site is fine in the meantime: it
   keeps showing the last version that worked.
