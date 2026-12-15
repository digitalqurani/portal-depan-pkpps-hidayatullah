
module.exports = (req, res) => {
  const commit = process.env.VERCEL_GIT_COMMIT_SHA || 'local';
  const branch = process.env.VERCEL_GIT_COMMIT_REF || 'development';

  res.setHeader('Cache-Control', 'no-store');

  res.status(200).json({
    version: 'V2.04',
    build: commit === 'local' ? 'LOCAL' : commit.substring(0, 7),
    branch
  });
};
