import Link from './Link.jsx';
import Icon from './Icon.jsx';
import { EXPERIENCE, JOB_TYPES, WORK_MODES, deadlineLabel, daysLeft, postedLabel } from '../lib/jobs.js';

export default function JobCard({ job }) {
  const left = daysLeft(job);
  const where = [job.location, job.work_mode !== 'onsite' && WORK_MODES[job.work_mode]].filter(Boolean).join(' · ');
  return (
    <li className="job-card card">
      <h2 className="job-title">
        <Link to={`/job/${job.id}`}>{job.title}</Link>
      </h2>
      <p className="company">{job.company}</p>
      <ul className="facts">
        {where && <li><Icon name="pin" size={16} />{where}</li>}
        <li><Icon name="briefcase" size={16} />{JOB_TYPES[job.job_type]} · {EXPERIENCE[job.experience]}</li>
      </ul>
      <p className="card-foot">
        <span className="muted">{postedLabel(job.created_at)}</span>
        <span className={left != null && left <= 3 ? 'deadline soon' : 'deadline'}>
          <Icon name="clock" size={15} />{deadlineLabel(job)}
        </span>
      </p>
    </li>
  );
}
