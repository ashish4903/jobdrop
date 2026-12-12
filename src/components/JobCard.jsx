import Link from './Link.jsx';
import Icon from './Icon.jsx';
import Avatar from './Avatar.jsx';
import SaveButton from './SaveButton.jsx';
import { EXPERIENCE, JOB_TYPES, WORK_MODES, deadlineLabel, daysLeft, postedLabel } from '../lib/jobs.js';
import { hueFor, isNew } from '../lib/brand.js';

export default function JobCard({ job, index = 0 }) {
  const left = daysLeft(job);
  const soon = left != null && left <= 3;
  return (
    <li className="job-card" style={{ '--i': Math.min(index, 12), '--h': hueFor(job.company) }}>
      <div className="card-top">
        <Avatar name={job.company} />
        <div className="card-head">
          <h2 className="job-title">
            <Link to={`/job/${job.id}`}>{job.title}</Link>
          </h2>
          <p className="company">{job.company}{isNew(job) && <span className="badge-new">New</span>}</p>
        </div>
        <SaveButton job={job} />
      </div>
      <ul className="tags">
        {job.location && <li className="tag-place"><Icon name="pin" size={14} />{job.location}</li>}
        {job.work_mode !== 'onsite' && <li className="tag-mode"><Icon name="house" size={14} />{WORK_MODES[job.work_mode]}</li>}
        <li className="tag-type"><Icon name="briefcase" size={14} />{JOB_TYPES[job.job_type]}</li>
        <li className="tag-exp"><Icon name="graduation" size={14} />{EXPERIENCE[job.experience]}</li>
      </ul>
      <div className="card-foot">
        <span className="muted">{postedLabel(job.created_at)}</span>
        <span className={soon ? 'deadline soon' : 'deadline'}>
          {soon ? <span aria-hidden="true">🔥</span> : <Icon name="clock" size={14} />} {deadlineLabel(job)}
        </span>
      </div>
    </li>
  );
}
